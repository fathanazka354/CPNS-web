const zlib = require('zlib');
const { config, getActiveModel, isAiConfigured } = require('../config/env');
const { CATEGORIES, OPTION_KEYS, SKD_CATEGORIES, normalizeCategory, normalizeQuestion } = require('../constants/cpns');
const { createApiError, runPrompt } = require('./aiClient');
const { generateExplanationsForQuestions } = require('./cpnsService');
const { buildImageExtractPrompt, buildPdfExtractPrompt } = require('./prompts');

function countPdfPages(pdfBuffer) {
  const latin = pdfBuffer.toString('latin1');
  const matches = latin.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === undefined) break;
    if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else if (next === 't') out += '\t';
    else if (next === 'b') out += '\b';
    else if (next === 'f') out += '\f';
    else if (next === '(' || next === ')' || next === '\\') out += next;
    else if (next === '\r' && raw[i + 1] === '\n') {
      i++;
    } else if (next === '\n' || next === '\r') {
      // line continuation
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      for (let j = 0; j < 2 && /[0-7]/.test(raw[i + 1] || ''); j++) {
        oct += raw[++i];
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw) {
  const hex = hexRaw.replace(/[^0-9a-fA-F]/g, '');
  if (!hex) return '';
  const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return bytes.toString('latin1');
}

function extractTextTokensFromContentStream(streamStr) {
  const chunks = [];
  const btRegex = /BT\b([\s\S]*?)\bET/g;
  let btMatch;

  while ((btMatch = btRegex.exec(streamStr)) !== null) {
    const block = btMatch[1];
    let i = 0;
    const len = block.length;
    const lineParts = [];

    const flushLine = () => {
      const joined = lineParts.join('').replace(/\s+/g, ' ').trim();
      if (joined) chunks.push(joined);
      lineParts.length = 0;
    };

    while (i < len) {
      const c = block[i];
      if (c === '(') {
        let depth = 1;
        let j = i + 1;
        while (j < len && depth > 0) {
          if (block[j] === '\\') {
            j += 2;
            continue;
          }
          if (block[j] === '(') depth++;
          else if (block[j] === ')') depth--;
          j++;
        }
        const literal = block.slice(i + 1, j - 1);
        lineParts.push(decodePdfLiteralString(literal));
        i = j;
        continue;
      }
      if (c === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1);
        if (end !== -1) {
          lineParts.push(decodePdfHexString(block.slice(i + 1, end)));
          i = end + 1;
          continue;
        }
      }
      if (c === 'T' && (block[i + 1] === 'd' || block[i + 1] === 'D' || block[i + 1] === '*')) {
        flushLine();
        i += 2;
        continue;
      }
      if (c === "'" || c === '"') {
        flushLine();
      }
      i++;
    }
    flushLine();
  }
  return chunks.join('\n');
}

function extractTextFromPdfBuffer(pdfBuffer) {
  const latin = pdfBuffer.toString('latin1');
  const pageCount = countPdfPages(pdfBuffer);
  const extractedSegments = [];

  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(latin)) !== null) {
    const dict = match[1];
    const rawStream = match[2];
    let decodedBuf = Buffer.from(rawStream, 'latin1');

    if (/\/FlateDecode/i.test(dict)) {
      try {
        decodedBuf = zlib.inflateSync(decodedBuf);
      } catch {
        try {
          decodedBuf = zlib.inflateRawSync(decodedBuf);
        } catch {
          continue;
        }
      }
    } else if (/\/Filter/i.test(dict) && !/\/FlateDecode/i.test(dict)) {
      continue;
    }

    const contentStr = decodedBuf.toString('latin1');
    if (!contentStr.includes('BT') || !contentStr.includes('ET')) continue;

    const text = extractTextTokensFromContentStream(contentStr);
    if (text && /[a-zA-Z0-9]{2,}/.test(text)) {
      extractedSegments.push(text);
    }
  }

  const combined = extractedSegments
    .join('\n')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text: combined, pageCount };
}

function inferCategoryFromText(text, fallback = 'TWK') {
  const low = String(text || '').toLowerCase();
  if (/pelayanan publik|rekan kerja|atasan|bawahan|radikalisme|jejaring kerja|profesionalisme|sikap anda|yang akan anda lakukan/.test(low)) {
    return 'TKP';
  }
  if (/deret|silogisme|semua .* adalah|sebagian .*|berbanding|persentase|km\/jam|rata-rata|x\s*[+\-*/=<>]\s*y|analogi|\b\d+\s*,\s*\d+\s*,\s*\d+/.test(low)) {
    return 'TIU';
  }
  if (/pancasila|uud\s*1945|bhinneka|nkri|bela negara|nasionalisme|integritas|pasal\s*\d+|bpupki|ppki|eyd|kalimat efektif/.test(low)) {
    return 'TWK';
  }
  return fallback;
}

function inferSubCategory(category, text) {
  const cfg = SKD_CATEGORIES[category] || SKD_CATEGORIES.TWK;
  const low = String(text || '').toLowerCase();
  if (category === 'TWK') {
    if (/pancasila|uud|pasal|nkri|bhinneka|sila/.test(low)) return 'Pilar Negara';
    if (/bela negara|pertahanan|ancaman|kedaulatan/.test(low)) return 'Bela Negara';
    if (/integritas|korupsi|jujur|kpk|gratifikasi/.test(low)) return 'Integritas';
    if (/eyd|kalimat efektif|ejaan|ide pokok|paragraf|kata baku/.test(low)) return 'Bahasa Negara';
    return 'Nasionalisme';
  }
  if (category === 'TIU') {
    if (/semua |sebagian |kesimpulan|premis/.test(low)) return 'Silogisme';
    if (/deret|angka selanjutnya|\d+\s*,\s*\d+\s*,\s*\d+/.test(low)) return 'Deret Angka';
    if (/:|berhubungan dengan|analogi/.test(low)) return 'Analogi Verbal';
    if (/urutan|duduk|jadwal|lebih tinggi|lebih cepat/.test(low)) return 'Penalaran Analitis';
    if (/manakah hubungan|kuantitas p|kuantitas q|p\s*>\s*q/.test(low)) return 'Perbandingan Kuantitatif';
    if (/gambar|pola|rotasi|pencerminan|figural/.test(low)) return 'Figural & Pola';
    if (/harga|diskon|kecepatan|waktu|pekerja|hari|umur/.test(low)) return 'Soal Cerita';
    return 'Berhitung & Aljabar';
  }
  if (category === 'TKP') {
    if (/aplikasi|sistem|digital|internet|email|teknologi|komputer|daring/.test(low)) return 'Teknologi Informasi & Komunikasi';
    if (/warga|pelanggan|masyarakat|antrean|loket|komplain|layanan/.test(low)) return 'Pelayanan Publik';
    if (/radikal|intoleran|teror|hoaks|ekstrem/.test(low)) return 'Anti Radikalisme';
    if (/adat|budaya|suku|agama|bahasa daerah|tradisi/.test(low)) return 'Sosial Budaya';
    if (/rekan|tim|divisi|rapat|kolaborasi|lintas/.test(low)) return 'Jejaring Kerja';
    return 'Profesionalisme';
  }
  return cfg.subCategories[0];
}

function parseAnswerKeySection(rawText) {
  const keyMap = new Map();
  const keySectionMatch = rawText.match(/(?:KUNCI JAWABAN|ANSWER KEY|JAWABAN)[\s:]*\n([\s\S]{10,4000})$/i);
  if (!keySectionMatch) return keyMap;

  const block = keySectionMatch[1];
  const pairRegex = /(?:^|\s)(\d{1,3})\s*[.):\-]?\s*([A-E])\b/g;
  let m;
  while ((m = pairRegex.exec(block)) !== null) {
    keyMap.set(Number(m[1]), m[2].toUpperCase());
  }
  return keyMap;
}

function parseCpnsQuestionsFromText(rawText, { categoryHint = 'auto', sourceLabel = 'Import PDF Lokal' } = {}) {
  const cleaned = String(rawText || '').replace(/\r/g, '').trim();
  if (!cleaned) return [];

  const externalKeys = parseAnswerKeySection(cleaned);
  const lines = cleaned.split('\n');

  let activeHeaderCategory = categoryHint !== 'auto' ? normalizeCategory(categoryHint) : null;
  const blocks = [];
  let current = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (categoryHint === 'auto') {
      if (/\b(?:TWK|TES WAWASAN KEBANGSAAN)\b/i.test(line) && line.length < 70) {
        activeHeaderCategory = 'TWK';
        continue;
      }
      if (/\b(?:TIU|TES INTELEGENSIA UMUM)\b/i.test(line) && line.length < 70) {
        activeHeaderCategory = 'TIU';
        continue;
      }
      if (/\b(?:TKP|TES KARAKTERISTIK PRIBADI)\b/i.test(line) && line.length < 70) {
        activeHeaderCategory = 'TKP';
        continue;
      }
    }

    const qStart = line.match(/^(?:Soal\s+)?(\d{1,3})\s*[.)]\s+(.+)$/i);
    if (qStart && Number(qStart[1]) >= 1 && Number(qStart[1]) <= 200) {
      if (current) blocks.push(current);
      current = {
        num: Number(qStart[1]),
        categoryHint: activeHeaderCategory,
        lines: [qStart[2]],
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  const parsed = [];
  for (const blk of blocks) {
    const full = blk.lines.join('\n');
    const optStartIdx = full.search(/(?:^|\n)\s*[A-E]\s*[.)]\s+/);
    if (optStartIdx === -1) continue;

    const questionText = full.slice(0, optStartIdx).trim();
    const rest = full.slice(optStartIdx).trim();

    const options = {};
    const optMatches = [...rest.matchAll(/(?:^|\n)\s*([A-E])\s*[.)]\s+([\s\S]*?)(?=(?:\n\s*[A-E]\s*[.)]\s+|\n\s*(?:Kunci|Jawaban|Pembahasan|Skor)\b|$))/gi)];
    for (const om of optMatches) {
      const k = om[1].toUpperCase();
      options[k] = om[2].replace(/\s+/g, ' ').trim();
    }

    const validOptsCount = OPTION_KEYS.filter((k) => options[k]).length;
    if (validOptsCount < 4 || questionText.length < 8) continue;

    for (const k of OPTION_KEYS) {
      if (!options[k]) options[k] = '-';
    }

    const keyMatch = rest.match(/(?:Kunci(?:\s+Jawaban)?|Jawaban)\s*[:=]\s*([A-E])\b/i);
    const explMatch = rest.match(/Pembahasan\s*[:=]\s*([\s\S]+)$/i);

    let correctAnswer = keyMatch ? keyMatch[1].toUpperCase() : externalKeys.get(blk.num) || 'A';
    let optionScores = null;

    // Check inline TKP weights e.g. "Skor: A=5, B=4, C=3, D=2, E=1"
    const scoreLineMatch = rest.match(/Skor\s*[:=]\s*([^\n]+)/i);
    if (scoreLineMatch) {
      const scorePairs = [...scoreLineMatch[1].matchAll(/([A-E])\s*[=:]\s*([1-5])/gi)];
      if (scorePairs.length >= 4) {
        optionScores = {};
        for (const sp of scorePairs) {
          optionScores[sp[1].toUpperCase()] = Number(sp[2]);
        }
      }
    }

    const category =
      categoryHint !== 'auto'
        ? normalizeCategory(categoryHint)
        : blk.categoryHint || inferCategoryFromText(`${questionText} ${Object.values(options).join(' ')}`, 'TWK');

    const normalized = normalizeQuestion(
      {
        category,
        subCategory: inferSubCategory(category, questionText),
        source: sourceLabel,
        question: questionText,
        options,
        correctAnswer,
        optionScores,
        explanation: explMatch ? explMatch[1].trim() : '',
      },
      sourceLabel
    );

    const hasAnswerKey = Boolean(keyMatch || externalKeys.has(blk.num) || optionScores);
    if (normalized) {
      parsed.push({ ...normalized, originalNumber: blk.num, hasAnswerKey });
    }
  }

  return parsed;
}

function parseRangeFilter(questionRange) {
  const clean = String(questionRange || '').trim();
  const m = clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return { start, end };
}

async function ensureExplanationsIfRequested(questions, generateExplanation) {
  if (!generateExplanation || !isAiConfigured()) return questions;
  const hasMissing = questions.some((q) => !String(q.explanation || '').trim());
  if (!hasMissing) return questions;
  const enriched = await generateExplanationsForQuestions({
    questions,
    overwriteExisting: false,
    hasAnswerKey: false,
  });
  return enriched.questions;
}

async function importFromPdf({
  pdfBase64 = '',
  rawText = '',
  fileName = 'dokumen-cpns.pdf',
  sourceLabel = '',
  categoryHint = 'auto',
  questionRange = '1-20',
  mode = 'auto',
  generateExplanation = true,
}) {
  const label = String(sourceLabel || fileName.replace(/\.pdf$/i, '') || 'Import PDF').trim();
  const effectiveMode = mode === 'auto' ? (isAiConfigured() ? 'ai' : 'local') : mode;

  if (!pdfBase64 && !String(rawText || '').trim()) {
    throw createApiError(400, 'Upload file PDF atau tempel teks soal terlebih dahulu.');
  }

  let localExtract = { text: String(rawText || '').trim(), pageCount: 0 };
  if (pdfBase64) {
    const cleanB64 = String(pdfBase64).replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (!buf.length) throw createApiError(400, 'File PDF kosong atau tidak valid.');
    if (effectiveMode === 'local') {
      localExtract = extractTextFromPdfBuffer(buf);
    } else {
      // Quick page count estimate without blocking AI mode
      localExtract.pageCount = countPdfPages(buf);
    }
  }

  if (effectiveMode === 'local') {
    const allParsed = parseCpnsQuestionsFromText(localExtract.text, { categoryHint, sourceLabel: label });
    const range = parseRangeFilter(questionRange);
    const filtered = range
      ? allParsed.filter((q) => q.originalNumber >= range.start && q.originalNumber <= range.end)
      : allParsed;

    const warnings = [];
    if (!localExtract.text) {
      warnings.push('Teks tidak terbaca dari PDF (kemungkinan PDF berupa gambar/scan atau font terenkode). Gunakan mode "AI Smart PDF Reader" untuk membacanya.');
    } else if (!filtered.length) {
      warnings.push('Teks PDF terbaca, tetapi pola nomor soal (1., A., B., C., D., E.) tidak cocok sempurna. Coba mode "AI Smart PDF Reader" agar AI mengekstrak secara cerdas.');
    }

    return {
      method: 'local',
      sourceLabel: label,
      pageCount: localExtract.pageCount,
      detectedTitle: label,
      notes: warnings.join(' ') || `Berhasil membaca ${filtered.length} soal dengan parser lokal.`,
      rawTextPreview: localExtract.text.slice(0, 1200),
      questions: filtered,
      warnings,
    };
  }

  // AI Mode (Gemini multimodal PDF or text prompt)
  const promptText = buildPdfExtractPrompt({
    categoryHint,
    questionRange,
    sourceLabel: label,
    generateExplanation,
    rawText: pdfBase64 ? '' : localExtract.text,
  });

  const cleanB64 = pdfBase64 ? String(pdfBase64).replace(/^data:[^;]+;base64,/, '') : '';
  const inlineParts = cleanB64
    ? [{ text: promptText }, { inlineData: { mimeType: 'application/pdf', data: cleanB64 } }]
    : undefined;

  const out = await runPrompt(promptText, {
    inlineParts,
    maxTokens: 16384,
    timeoutMs: 120000,
  });

  const normalized = (Array.isArray(out?.questions) ? out.questions : [])
    .map((q) => {
      const norm = normalizeQuestion({ ...q, source: label }, label);
      if (!norm) return null;
      const num = Number(q?.originalNumber);
      return Number.isFinite(num) && num > 0 ? { ...norm, originalNumber: num } : norm;
    })
    .filter(Boolean);

  if (!normalized.length) {
    throw createApiError(422, 'AI tidak menemukan soal pilihan ganda yang valid pada rentang tersebut. Coba periksa PDF atau ubah rentang nomor soal.');
  }

  const finalQuestions = await ensureExplanationsIfRequested(normalized, generateExplanation);

  return {
    method: 'ai',
    provider: config.aiProvider,
    model: getActiveModel(),
    sourceLabel: label,
    pageCount: localExtract.pageCount,
    detectedTitle: out?.detectedTitle || label,
    totalEstimatedQuestions: Number(out?.totalEstimatedQuestions) || finalQuestions.length,
    notes: out?.notes || `Berhasil mengekstrak ${finalQuestions.length} soal dengan AI.`,
    questions: finalQuestions,
    warnings: [],
  };
}

async function importFromImages({
  images = [],
  sourceLabel = '',
  categoryHint = 'auto',
  generateExplanation = true,
}) {
  const validImages = (Array.isArray(images) ? images : []).filter((img) => img && img.base64);
  if (!validImages.length) {
    throw createApiError(400, 'Pilih atau tempel minimal satu gambar soal terlebih dahulu.');
  }
  if (!isAiConfigured()) {
    throw createApiError(400, 'Pembacaan soal dari gambar memerlukan API key AI (GEMINI_API_KEY atau ANTHROPIC_API_KEY) di .env.');
  }

  const label = String(sourceLabel || validImages[0]?.fileName?.replace(/\.[^.]+$/, '') || 'Import Gambar').trim();
  const promptText = buildImageExtractPrompt({
    categoryHint,
    sourceLabel: label,
    generateExplanation,
    imageCount: validImages.length,
  });

  const inlineParts = [{ text: promptText }];
  for (const img of validImages.slice(0, 8)) {
    const rawStr = String(img.base64 || '');
    const dataUrlMatch = rawStr.match(/^data:([^;]+);base64,(.+)$/);
    const mimeType = (img.mimeType || dataUrlMatch?.[1] || 'image/png').split(';')[0].trim().toLowerCase();
    const data = dataUrlMatch ? dataUrlMatch[2] : rawStr;
    if (data) {
      inlineParts.push({ inlineData: { mimeType, data } });
    }
  }

  const out = await runPrompt(promptText, {
    inlineParts,
    maxTokens: 16384,
    timeoutMs: 120000,
  });

  const normalized = (Array.isArray(out?.questions) ? out.questions : [])
    .map((q) => {
      const norm = normalizeQuestion({ ...q, source: label }, label);
      if (!norm) return null;
      const num = Number(q?.originalNumber);
      return Number.isFinite(num) && num > 0 ? { ...norm, originalNumber: num } : norm;
    })
    .filter(Boolean);

  if (!normalized.length) {
    throw createApiError(422, 'AI tidak menemukan soal pilihan ganda yang terbaca jelas pada gambar tersebut.');
  }

  const finalQuestions = await ensureExplanationsIfRequested(normalized, generateExplanation);

  if (validImages.length === 1 && finalQuestions.length === 1 && !finalQuestions[0].visual) {
    const q0 = finalQuestions[0];
    const looksFigural =
      q0.subCategory === 'Figural & Pola' ||
      /gambar\s+[a-e]|perhatikan gambar|pola gambar|pencerminan|rotasi/i.test(
        `${q0.question} ${Object.values(q0.options || {}).join(' ')}`
      );
    if (looksFigural) {
      const rawStr = String(validImages[0].base64 || '');
      const dataUrl = rawStr.startsWith('data:')
        ? rawStr
        : `data:${validImages[0].mimeType || 'image/png'};base64,${rawStr}`;
      finalQuestions[0] = { ...q0, visual: { type: 'image', dataUrl } };
    }
  }

  return {
    method: 'ai-image',
    provider: config.aiProvider,
    model: getActiveModel(),
    sourceLabel: label,
    detectedTitle: out?.detectedTitle || label,
    notes: out?.notes || `Berhasil membaca ${finalQuestions.length} soal dari ${validImages.length} gambar.`,
    questions: finalQuestions,
    warnings: [],
  };
}

module.exports = {
  extractTextFromPdfBuffer,
  parseCpnsQuestionsFromText,
  importFromPdf,
  importFromImages,
};
