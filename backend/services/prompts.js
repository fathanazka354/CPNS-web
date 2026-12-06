const { SKD_CATEGORIES } = require('../constants/cpns');

const READABLE_EXPLANATION_RULE = `ATURAN FORMAT PEMBAHASAN (WAJIB MUDAH DIBACA MANUSIA):
- Tulis dengan bahasa yang ringkas, jelas, langsung ke inti, dan terstruktur menggunakan baris baru (\\n) agar nyaman dibaca.
- DILARANG menulis monolog internal/kebingungan (seperti "Tunggu, mari kita hitung ulang...", "Apakah ada kesalahan?", "Mungkin soal typo?", atau memaksakan hitungan yang salah demi mencocokkan kunci yang keliru).
- Jangan menumpuk semua langkah dalam satu paragraf panjang! Pisahkan antar bagian dengan baris baru (\\n\\n):
  * Untuk hitungan/penalaran: gunakan format "Diketahui:\\n- ...\\n\\nLangkah Penyelesaian:\\n1. ...\\n2. ...\\n\\nKesimpulan:\\nJawaban yang tepat adalah [Huruf] ([Nilai])."
  * Untuk materi/kasus (TWK/TKP): gunakan format "Inti Soal:\\n...\\n\\nAnalisis:\\n- ...\\n\\nKesimpulan:\\nJawaban paling tepat adalah [Huruf] karena ..."`;

function buildGenerateCpnsQuestionsPrompt({
  category = 'TWK',
  subCategory = '',
  count = 5,
  difficulty = 'Sedang-HOTS',
  topicFocus = '',
  tiuFormat = 'baru',
  avoidQuestions = [],
}) {
  const cfg = SKD_CATEGORIES[category] || SKD_CATEGORIES.TWK;
  const subList = cfg.subCategories.join(', ');
  const subNote = subCategory && subCategory !== 'random'
    ? `Fokus khusus pada sub-materi: "${subCategory}".`
    : category === 'TIU' && tiuFormat === 'baru'
      ? `Distribusikan pada sub-materi TIU Format Baru: Analogi Verbal (Analogi Kalimat), Silogisme, Penalaran Analitis, Perbandingan Kuantitatif (X vs Y), Soal Cerita Kontekstual.`
      : `Sebarkan secara merata di antara sub-materi resmi: ${subList}.`;
  const focusNote = topicFocus ? `Penekanan topik/konteks tambahan: "${topicFocus}".` : '';
  const avoidBlock = avoidQuestions.length
    ? `\nJangan ulangi soal-soal berikut:\n- ${avoidQuestions.slice(0, 8).join('\n- ')}`
    : '';

  const tiuFormatBaruRule =
    category === 'TIU' && tiuFormat === 'baru'
      ? `\nATURAN TIU FORMAT BARU (WAJIB DIPATUHI):
- Fokus utama pada penalaran logis, literasi, & pemecahan masalah (HOTS), BUKAN hafalan kosakata atau hitung cepat aljabar mentah.
- VERBAL: DILARANG membuat soal Sinonim, Antonim, atau analogi 2 kata singkat (A : B = C : D). Soal Analogi WAJIB berbentuk ANALOGI KALIMAT (mencari kalimat dengan pola hubungan sebab-akibat/fungsi/logika yang setara dengan kalimat soal).
- NUMERIK: Dominankan SOAL CERITA KONTEKSTUAL multi-langkah dan PERBANDINGAN KUANTITATIF (X vs Y / P vs Q), hindari aljabar langsung atau deret angka sederhana yang terlalu singkat.
- PANJANG & LITERASI: Gunakan teks narasi yang lebih panjang dan kontekstual (3–6 kalimat untuk soal cerita/analitis/silogisme) yang menguji kemampuan skimming cepat.`
      : '';

  const tkpRule =
    category === 'TKP'
      ? `ATURAN KHUSUS TKP:
- Buat skenario kasus kerja ASN / pelayanan publik / sosial budaya / TIK / profesionalisme / anti-radikalisme yang realistis dan bernuansa (tidak terlalu klise).
- Kelima opsi (A, B, C, D, E) semuanya harus terlihat masuk akal dan positif/konstruktif, tetapi memiliki tingkat efektivitas, inisiatif, empati, dan kepatuhan regulasi yang bertingkat dari 1 sampai 5.
- Wajib isi "optionScores" berisi skor unik 1, 2, 3, 4, 5 untuk masing-masing A, B, C, D, E (misal {"A":3,"B":5,"C":2,"D":4,"E":1}), dan "correctAnswer" adalah huruf dengan skor 5.
- Di "explanation", jelaskan urutan skor 5 -> 1 beserta alasan indikator ASN BerAKHLAK mengapa opsi skor 5 paling unggul dibanding opsi skor 4.`
      : `ATURAN KHUSUS ${category}:
- Gunakan standar soal HOTS SKD CPNS BKN terbaru (analitis, berbasis studi kasus/penerapan untuk TWK, atau penalaran logis/numerik akurat untuk TIU).
- Pastikan hanya ada 1 jawaban paling tepat ("correctAnswer": "A"|"B"|"C"|"D"|"E") dan 4 pengecoh yang logis.
- Verifikasi perhitungan matematika/silogisme 100% akurat dan PASTIKAN huruf "correctAnswer" menunjuk ke opsi yang benar-benar berisi nilai hasil hitungan/analisis (misal jika hasil = 25 dan C = "25", maka "correctAnswer" wajib "C", jangan tertukar huruf)!${tiuFormatBaruRule}`;

  return `Kamu adalah penyusun soal & tutor ahli SKD CPNS BKN / KemenPAN-RB Indonesia.
Buat tepat ${count} soal latihan ${category} (${cfg.name}) tingkat kesulitan ${difficulty}.
${subNote}
${focusNote}
${tkpRule}
${READABLE_EXPLANATION_RULE}${avoidBlock}

Format output WAJIB JSON valid tanpa markdown dengan struktur:
{
  "questions": [
    {
      "category": "${category}",
      "subCategory": "pilih dari: ${subList}",
      "difficulty": "${difficulty}",
      "question": "teks soal lengkap dan jelas",
      "options": {
        "A": "pilihan A",
        "B": "pilihan B",
        "C": "pilihan C",
        "D": "pilihan D",
        "E": "pilihan E"
      },
      "correctAnswer": "A",
      "optionScores": ${category === 'TKP' ? '{"A":5,"B":4,"C":3,"D":2,"E":1}' : 'null'},
      "explanation": "pembahasan terstruktur dengan baris baru (\\n) sesuai aturan format (Diketahui/Langkah/Kesimpulan atau Inti/Analisis/Kesimpulan)",
      "keyTip": "trik cepat / kata kunci untuk menjawab soal tipe ini dalam < 50 detik",
      "commonTrap": "jebakan umum yang sering membuat peserta salah memilih"
    }
  ]
}`;
}

function buildExplainQuestionPrompt({ questionObj, userAnswer = '' }) {
  const optsText = Object.entries(questionObj.options || {})
    .map(([k, v]) => `${k}. ${v}`)
    .join('\n');

  const hasSavedExplanation = Boolean(String(questionObj.explanation || '').trim());
  const savedAns = String(questionObj.correctAnswer || 'A').trim().toUpperCase();
  const savedExplLine = hasSavedExplanation
    ? `Pembahasan Tersimpan: "${String(questionObj.explanation).trim()}"\n`
    : '';
  const tkpExtra =
    questionObj.category === 'TKP'
      ? hasSavedExplanation
        ? `Bobot Skor TKP tersimpan: ${JSON.stringify(questionObj.optionScores || {})}. Jelaskan mengapa opsi skor 5 paling tepat dibanding opsi skor 4 dan 3 berdasarkan nilai dasar ASN BerAKHLAK (koreksi jika ada yang kurang tepat).`
        : `Tentukan bobot skor TKP (5 paling ideal hingga 1 paling kurang tepat) berdasarkan nilai dasar ASN BerAKHLAK (catatan bobot saat ini: ${JSON.stringify(questionObj.optionScores || {})}, koreksi jika perlu) dan jelaskan alasan perbandingannya.`
      : `Kunci Tersimpan: ${savedAns}.
${savedExplLine}Analisis soal secara teliti.
- Jika kunci tersimpan (${savedAns}) sudah benar atau soal bersifat nuansa/interpretasi dan tidak ada opsi lain yang secara objektif lebih benar, PERTAHANKAN "correctAnswer": "${savedAns}" dan jelaskan mengapa opsi tersebut yang dipilih.
- HANYA ubah "correctAnswer" jika terbukti secara objektif salah (misalnya hasil hitungan matematika, silogisme, atau fakta hukum/KBBI jelas-jelas menunjuk opsi lain yang lebih tepat). JANGAN mengganti kunci menjadi "A" jika opsi A sendiri tidak memenuhi pertanyaan!`;

  return `Kamu adalah Tutor Ahli SKD CPNS Indonesia. Berikan pembahasan yang akurat, terstruktur rapi, dan sangat mudah dibaca untuk soal berikut.

Kategori: ${questionObj.category} · Sub-materi: ${questionObj.subCategory || '-'}
Soal:
"""${questionObj.question}"""

Pilihan:
${optsText}

${tkpExtra}
Jawaban Peserta: ${userAnswer || '(belum memilih)'}

${READABLE_EXPLANATION_RULE}

Balas HANYA dengan JSON valid tanpa markdown:
{
  "correctAnswer": "${savedAns}",
  "verifiedOptionText": "salin persis teks dari pilihan yang benar sesuai correctAnswer",
  "explanation": "pembahasan terstruktur rapi dengan \\n antar bagian (Diketahui / Langkah Penyelesaian / Kesimpulan), tanpa monolog internal",
  "optionAnalysis": [
    {"option": "A", "status": "Benar/Skor 5/Salah", "reason": "alasan singkat dan jelas (1 kalimat)"}
  ],
  "keyTip": "trik cepat / rumus / dasar pasal yang wajib diingat",
  "commonTrap": "jebakan yang harus dihindari peserta",
  "relatedConcept": "konsep materi terkait yang perlu dipelajari kembali"
}`;
}

function buildSolveAndExplainBatchPrompt({ questions = [] }) {
  const itemsText = questions
    .map((q) => {
      const optsLines = ['A', 'B', 'C', 'D', 'E']
        .map((k) => `${k}. ${q.options?.[k] || '(kosong)'}`)
        .join('\n');
      const hasOpts = ['A', 'B', 'C', 'D', 'E'].filter((k) => {
        const val = String(q.options?.[k] || '').trim();
        return val && val !== '-';
      }).length >= 2;

      return `--- ITEM index=${q.index} ---
Kategori saat ini: ${q.category || 'auto'}
Sub-materi saat ini: ${q.subCategory || 'auto'}
Status opsi: ${hasOpts ? 'Opsi A-E sudah tersedia (PERTAHANKAN teks opsi apa adanya, jangan ubah)' : 'Opsi belum lengkap/kosong (BUATKAN 5 opsi A-E standar CAT SKD CPNS yang logis)'}
Status kunci saat ini: ${q.hasAnswerKey ? `Ada kunci sementara "${q.correctAnswer}" (verifikasi kebenarannya)` : 'BELUM ADA KUNCI JAWABAN — selesaikan soal secara mandiri berdasarkan pengetahuanmu'}
Soal:
"""${q.question}"""
Pilihan:
${optsLines}`;
    })
    .join('\n\n');

  return `Kamu adalah Tutor & Penyusun Soal Ahli SKD CPNS BKN / KemenPAN-RB Indonesia.
User mengunggah soal (bisa tanpa kunci jawaban atau tanpa pembahasan). Tugasmu menyelesaikan setiap soal secara akurat berdasarkan pengetahuanmu tentang materi SKD CPNS (TWK, TIU, TKP), regulasi/UUD 1945/Pancasila/ASN BerAKHLAK, serta penalaran verbal/numerik/analitis, lalu menghasilkan pembahasan yang lengkap dan mudah dipahami.

ATURAN PENTING:
1. Jika Status opsi menyatakan opsi sudah tersedia, set "options": null (jangan mengubah opsi asli). Jika opsi belum lengkap/kosong, isi "options": {"A":"...","B":"...","C":"...","D":"...","E":"..."} yang realistis berstandar CAT CPNS.
2. Tentukan "category" ("TWK" | "TIU" | "TKP") dan "subCategory" yang paling tepat dari daftar resmi:
   - TWK: Nasionalisme, Integritas, Bela Negara, Pilar Negara, Bahasa Negara
   - TIU: Analogi Verbal, Silogisme, Penalaran Analitis, Deret Angka, Berhitung & Aljabar, Perbandingan Kuantitatif, Soal Cerita, Figural & Pola
   - TKP: Pelayanan Publik, Jejaring Kerja, Sosial Budaya, Teknologi Informasi & Komunikasi, Profesionalisme, Anti Radikalisme
3. Untuk TWK & TIU: verifikasi perhitungan/logika/pasal 100% akurat. Sebelum menetapkan huruf "correctAnswer" ("A"-"E"), COCOKKAN hasil akhir hitungan/kesimpulan dengan teks tiap opsi A..E (misal jika hasil = 25 dan opsi C = "25", maka "correctAnswer" WAJIB "C", jangan tertukar dengan huruf lain!), salin teks opsi tersebut ke "verifiedOptionText", dan set "optionScores": null.
4. Untuk TKP: isi "optionScores" dengan bobot unik 1 sampai 5 untuk masing-masing A..E sesuai nilai ASN BerAKHLAK, set "correctAnswer" ke huruf dengan skor 5, dan salin teks opsi skor 5 ke "verifiedOptionText".
5. Tulis "explanation" secara runtut, jelas, dan tuntas, serta isi "keyTip" dan "commonTrap".

${READABLE_EXPLANATION_RULE}

Daftar soal:
${itemsText}

Balas HANYA dengan JSON valid tanpa markdown:
{
  "results": [
    {
      "index": 0,
      "category": "TWK",
      "subCategory": "Pilar Negara",
      "options": null,
      "correctAnswer": "A",
      "verifiedOptionText": "teks opsi yang paling tepat",
      "optionScores": null,
      "explanation": "pembahasan lengkap berdasarkan pengetahuan",
      "keyTip": "trik cepat / kata kunci",
      "commonTrap": "jebakan umum"
    }
  ]
}`;
}

function buildPdfExtractPrompt({
  categoryHint = 'auto',
  questionRange = '1-20',
  sourceLabel = 'Import PDF',
  generateExplanation = true,
  rawText = '',
}) {
  const catInstruction =
    categoryHint && categoryHint !== 'auto'
      ? `Semua soal di bagian ini dikategorikan sebagai "${categoryHint}" (kecuali sangat jelas terlihat kategori lain).`
      : 'Deteksi kategori setiap soal secara otomatis: "TWK" (kebangsaan, Pancasila, UUD 1945, bela negara, bahasa Indonesia), "TIU" (verbal, analogi, silogisme, analitis, deret, numerik, soal cerita, figural), atau "TKP" (sikap kerja, pelayanan publik, jejaring kerja, sosial budaya, TIK, profesionalisme, anti-radikalisme).';

  const rangeInstruction =
    questionRange && questionRange.toLowerCase() !== 'all'
      ? `Jika soal pada dokumen memiliki nomor urut (misal 1..110), fokus EKSTRAK soal pada rentang nomor: ${questionRange} agar output lengkap dan tidak terpotong. Namun jika soal tidak bernomor atau hanya berisi beberapa soal lepas, ekstrak semua soal yang ada.`
      : 'Ekstrak semua soal yang terbaca (maksimal 25 soal per batch; jika lebih dari 25, prioritaskan 25 soal pertama dan sebutkan di "notes" agar user lanjut batch berikutnya).';

  const explInstruction = generateExplanation
    ? 'Jika dokumen sudah memuat pembahasan, rangkum secara jelas. Jika dokumen HANYA berisi soal tanpa kunci/pembahasan, SELESAIKAN soal secara akurat berdasarkan pengetahuanmu (tentukan jawaban paling tepat atau bobot TKP 1-5), lalu wajib tulis "explanation", "keyTip", dan "commonTrap" yang lengkap!'
    : 'Ekstrak pembahasan apa adanya hanya jika tertulis di dokumen; jika dokumen tidak mencantumkan pembahasan, isi "explanation": "", "keyTip": "", "commonTrap": "" (kosongkan agar ekstraksi cepat dan tidak terpotong).';

  const textPayload = rawText
    ? `\nBerikut teks hasil ekstrak dari dokumen:\n"""${rawText.slice(0, 120000)}"""`
    : '\nBaca dokumen PDF terlampir halaman demi halaman dengan cermat.';

  return `Kamu adalah parser dokumen soal CPNS SKD profesional. Tugasmu membaca dokumen soal (PDF atau teks) dan mengekstrak soal ke format JSON terstruktur.

Sumber paket: "${sourceLabel}"
${catInstruction}
${rangeInstruction}
${explInstruction}
${READABLE_EXPLANATION_RULE}
${textPayload}

ATURAN PENTING:
1. Pertahankan teks soal dan opsi A, B, C, D, E secara akurat jika sudah ada di dokumen (termasuk angka, pecahan, simbol, pernyataan silogisme). Jika user hanya mengunggah teks soal tanpa opsi A-E, buatkan 5 opsi A-E berstandar CAT CPNS yang logis agar soal siap dikerjakan. Jika ada soal figural yang bergambar di PDF dan tidak bisa direkonstruksi hanya teks, deskripsikan bentuk/pola gambarnya secara jelas di teks soal atau lewati jika tidak terbaca sama sekali sambil memberi catatan di "notes".
2. Untuk TKP, jika dokumen mencantumkan bobot 1-5 tiap opsi (misal A=5, B=3...), masukkan ke "optionScores". Jika tidak tercantum, tentukan bobot unik 1-5 secara logis berdasarkan standar ASN BerAKHLAK.
3. Untuk TWK dan TIU, set "optionScores": null dan pastikan "correctAnswer" adalah satu huruf ("A"|"B"|"C"|"D"|"E") yang cocok persis dengan nilai hasil hitungan/kesimpulan di pembahasan (misal jika hasil = 25 dan opsi C = "25", pastikan "correctAnswer" = "C", jangan tertukar huruf opsi).
4. Isi "totalEstimatedQuestions" dengan perkiraan jumlah total seluruh soal di seluruh dokumen (misalnya nomor soal terakhir yang terlihat seperti 100 atau 110).
5. Pilih "subCategory" yang paling sesuai dari daftar resmi:
   - TWK: Nasionalisme, Integritas, Bela Negara, Pilar Negara, Bahasa Negara
   - TIU: Analogi Verbal, Silogisme, Penalaran Analitis, Deret Angka, Berhitung & Aljabar, Perbandingan Kuantitatif, Soal Cerita, Figural & Pola
   - TKP: Pelayanan Publik, Jejaring Kerja, Sosial Budaya, Teknologi Informasi & Komunikasi, Profesionalisme, Anti Radikalisme

Balas HANYA dengan JSON valid tanpa markdown:
{
  "detectedTitle": "judul dokumen/tryout jika ada",
  "totalEstimatedQuestions": 0,
  "notes": "catatan singkat hasil pembacaan (misal rentang nomor yang diekstrak)",
  "questions": [
    {
      "originalNumber": 1,
      "category": "TWK",
      "subCategory": "Pilar Negara",
      "question": "teks soal",
      "options": {"A": "", "B": "", "C": "", "D": "", "E": ""},
      "correctAnswer": "A",
      "optionScores": null,
      "explanation": "pembahasan",
      "keyTip": "trik singkat",
      "commonTrap": "jebakan umum"
    }
  ]
}`;
}

function buildMaterialStudyGuidePrompt({ category, subCategory }) {
  return `Kamu adalah Mentor CPNS SKD BKN berpengalaman. Buat catatan belajar tambahan + 2 contoh soal cepat untuk materi:
Kategori: ${category}
Sub-materi: ${subCategory}

Balas HANYA dengan JSON valid tanpa markdown:
{
  "ringkasanInti": "ringkasan padat dan aplikatif tentang cara menaklukkan sub-materi ini di CAT CPNS",
  "poinWajibHafal": ["poin 1", "poin 2", "poin 3", "poin 4"],
  "rumusAtauTrik": ["trik cepat 1", "trik cepat 2", "trik cepat 3"],
  "contohSoal": [
    {
      "question": "contoh soal singkat",
      "options": {"A": "", "B": "", "C": "", "D": "", "E": ""},
      "correctAnswer": "A",
      "explanation": "pembahasan ringkas"
    }
  ]
}`;
}

function buildImageExtractPrompt({
  categoryHint = 'auto',
  sourceLabel = 'Import Gambar',
  generateExplanation = true,
  imageCount = 1,
}) {
  const catInstruction =
    categoryHint && categoryHint !== 'auto'
      ? `Semua soal pada gambar dikategorikan sebagai "${categoryHint}" (kecuali sangat jelas terlihat kategori lain).`
      : 'Deteksi kategori setiap soal secara otomatis: "TWK", "TIU", atau "TKP".';

  const explInstruction = generateExplanation
    ? 'Jika gambar sudah memuat kunci/pembahasan, rangkum secara jelas. Jika gambar HANYA berisi soal tanpa kunci atau pembahasan, SELESAIKAN soal secara cermat berdasarkan pengetahuanmu (tentukan jawaban paling tepat atau bobot TKP 1-5), lalu wajib tulis "explanation", "keyTip", dan "commonTrap" yang lengkap!'
    : 'Ekstrak pembahasan apa adanya jika terlihat pada gambar; jika tidak ada, tulis ringkasan singkat alasan jawaban benarnya.';

  return `Kamu adalah pembaca & parser soal CPNS SKD profesional. Tugasmu membaca ${imageCount} gambar soal terlampir (screenshot, foto buku/modul, atau soal bergambar) dan mengekstraknya menjadi soal pilihan ganda JSON terstruktur.

Sumber paket: "${sourceLabel}"
${catInstruction}
${explInstruction}

${READABLE_EXPLANATION_RULE}

ATURAN PENTING:
1. Baca seluruh teks soal, angka, pecahan, tabel, pola deret, atau gambar figural pada screenshot/foto secara teliti. Jika soal TIU Figural memiliki gambar/diagram pada foto, deskripsikan bentuk/unsur/pola gambar tersebut secara sangat jelas pada teks "question" sehingga tetap bisa dikerjakan peserta.
2. Ekstrak seluruh opsi A, B, C, D, E secara lengkap jika tersedia pada gambar. Jika gambar hanya memuat pertanyaan tanpa pilihan A-E, buatkan 5 opsi A-E standar CAT CPNS yang logis agar soal tetap bisa dikerjakan.
3. Untuk TKP, isi "optionScores" dengan bobot unik 1 sampai 5 untuk masing-masing A..E (atau tentukan secara logis sesuai standar ASN BerAKHLAK jika tidak tercantum di gambar) dan set "correctAnswer" ke huruf skor 5.
4. Untuk TWK dan TIU, set "optionScores": null dan pastikan "correctAnswer" adalah satu huruf ("A"|"B"|"C"|"D"|"E") yang cocok persis dengan nilai hasil hitungan/kesimpulan di pembahasan (jangan sampai huruf opsi tertukar dengan nilai jawaban).
5. Pilih "subCategory" dari daftar resmi:
   - TWK: Nasionalisme, Integritas, Bela Negara, Pilar Negara, Bahasa Negara
   - TIU: Analogi Verbal, Silogisme, Penalaran Analitis, Deret Angka, Berhitung & Aljabar, Perbandingan Kuantitatif, Soal Cerita, Figural & Pola
   - TKP: Pelayanan Publik, Jejaring Kerja, Sosial Budaya, Teknologi Informasi & Komunikasi, Profesionalisme, Anti Radikalisme

Balas HANYA dengan JSON valid tanpa markdown:
{
  "detectedTitle": "judul modul/paket jika terlihat pada gambar",
  "notes": "catatan singkat hasil pembacaan gambar",
  "questions": [
    {
      "originalNumber": 1,
      "category": "TWK",
      "subCategory": "Pilar Negara",
      "question": "teks soal lengkap",
      "options": {"A": "", "B": "", "C": "", "D": "", "E": ""},
      "correctAnswer": "A",
      "optionScores": null,
      "explanation": "pembahasan",
      "keyTip": "trik singkat",
      "commonTrap": "jebakan umum"
    }
  ]
}`;
}

function buildRepairOrReplaceQuestionPrompt({ questionObj, reportReason = '', reportNote = '' }) {
  const optsText = ['A', 'B', 'C', 'D', 'E']
    .map((k) => `${k}. ${questionObj.options?.[k] || '(kosong)'}`)
    .join('\n');

  return `Kamu adalah Editor & Penyusun Soal Ahli SKD CPNS BKN / KemenPAN-RB Indonesia.
Peserta melaporkan kendala pada soal berikut. Tugasmu memeriksa soal ini secara menyeluruh, menentukan apakah cukup diperbaiki ("fix") atau perlu diganti soal baru sejenis ("replace"), dan memastikan soal menjadi 100% valid, bebas typo, dan kunci jawabannya cocok persis dengan opsi.

Laporan Peserta:
- Alasan: ${reportReason || 'Kunci jawaban atau teks soal keliru'}
- Catatan Tambahan: ${reportNote || '(tidak ada catatan tambahan)'}

Data Soal Saat Ini:
Kategori: ${questionObj.category} · Sub-materi: ${questionObj.subCategory || '-'}
Soal:
"""${questionObj.question}"""

Pilihan:
${optsText}

Kunci Tersimpan Saat Ini: ${questionObj.correctAnswer || '-'}
Pembahasan Tersimpan Saat Ini: ${questionObj.explanation || '(kosong)'}

ATURAN KEPUTUSAN:
1. Pilih "action": "fix" jika soal intinya bagus namun hanya salah kunci jawaban, pembahasan keliru, atau ada typo kecil/angka kurang tepat yang mudah dibenarkan sambil mempertahankan konteks soal aslinya.
2. Pilih "action": "replace" jika soal aslinya rusak parah, terpotong, tidak masuk akal, atau mustahil dijawab sehingga lebih baik dibuatkan 1 soal baru berkualitas HOTS pada kategori & sub-materi yang sama.
3. Untuk TWK & TIU: verifikasi hitungan/logika/pasal 100% akurat. Pastikan "correctAnswer" ("A"-"E") benar-benar menunjuk pada opsi yang berisi hasil hitungan/jawaban benar, dan salin teks opsi tersebut ke "verifiedOptionText". Set "optionScores": null.
4. Untuk TKP: isi "optionScores" unik 1..5 untuk A..E sesuai nilai ASN BerAKHLAK, set "correctAnswer" ke huruf skor 5, dan salin teksnya ke "verifiedOptionText".
5. Jelaskan perubahan yang dilakukan secara ringkas pada "repairSummary".

${READABLE_EXPLANATION_RULE}

Balas HANYA dengan JSON valid tanpa markdown:
{
  "action": "fix",
  "repairSummary": "ringkasan singkat apa yang diperbaiki/diganti",
  "category": "${questionObj.category}",
  "subCategory": "${questionObj.subCategory || ''}",
  "question": "teks soal final yang bersih dan bebas typo",
  "options": {"A": "", "B": "", "C": "", "D": "", "E": ""},
  "correctAnswer": "A",
  "verifiedOptionText": "salin persis teks opsi jawaban yang benar",
  "optionScores": ${questionObj.category === 'TKP' ? '{"A":5,"B":4,"C":3,"D":2,"E":1}' : 'null'},
  "explanation": "pembahasan terstruktur rapi dengan \\n antar bagian",
  "keyTip": "trik cepat",
  "commonTrap": "jebakan umum"
}`;
}

module.exports = {
  buildGenerateCpnsQuestionsPrompt,
  buildExplainQuestionPrompt,
  buildSolveAndExplainBatchPrompt,
  buildRepairOrReplaceQuestionPrompt,
  buildPdfExtractPrompt,
  buildImageExtractPrompt,
  buildMaterialStudyGuidePrompt,
};
