export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY belum diatur di Environment Variables Vercel.' });
  }

  try {
    const {
      audioBase64,
      mimeType = 'audio/wav',
      modelName = 'gemini-3.5-flash-lite',
      totalDuration = 0,
      targetDuration = 0
    } = req.body || {};

    if (!audioBase64) {
      return res.status(400).json({ error: 'Data audio tidak ditemukan.' });
    }

    const targetInstruction =
      Number(targetDuration) > 0
        ? `Target durasi total video gabungan yang diinginkan kreator adalah sekitar ${Number(targetDuration).toFixed(1)} detik (tidak harus saklek persis, cukup mendekati target tersebut secara wajar dan tetap menjaga kalimat utuh tanpa terpotong di tengah). Jika durasi keseluruhan terlalu panjang melebihi target, prioritaskan take yang lebih ringkas/lancar atau seleksi bagian yang paling inti.`
        : `Tidak ada batas target durasi khusus; pilih satu take terbaik di setiap kelompok kalimat yang valid.`;

    const prompt = `Kamu adalah asisten editor video profesional. Tugasmu menganalisis rekaman audio mentah dari seorang konten kreator (total durasi video: ${Number(totalDuration).toFixed(2)} detik) yang berisi banyak percobaan/take berulang, jeda hening, dan bagian gagal (fail/ngelantur/tidak jelas).

${targetInstruction}

Lakukan langkah berikut secara teliti:
1. Identifikasi setiap segmen ucapan dari awal sampai akhir audio dengan waktu mulai (start) dan waktu selesai (end) dalam satuan DETIK (angka desimal akurat, misal 1.25). Beri sedikit margin 0.15 detik sebelum suara mulai dan sesudah suara selesai agar potongan tidak terpotong kasar.
2. Kelompokkan segmen yang mengucapkan kalimat atau topik yang sama/mirip ke dalam satu grup (misal: group_id: 1 untuk pengulangan kalimat pertama, group_id: 2 untuk kalimat kedua, dst.).
3. Deteksi segmen yang merupakan bagian gagal: ucapan terbata-bata parah, salah ucap, suara tidak jelas, ngelantur, batuk, atau jeda kosong tanpa konten. Tandai is_fail = true untuk segmen seperti ini.
4. Untuk setiap group_id yang valid (bukan fail), pilih TEPAT SATU segmen terbaik (selected = true) yang pelafalannya paling lancar, jelas, intonasinya hidup, dan durasinya pas. Segmen lain di grup yang sama set selected = false (sebagai cadangan). Semua segmen dengan is_fail = true wajib set selected = false.
5. Susun urutan segmen berdasarkan alur cerita/ucapan yang benar dari awal sampai akhir.

Kembalikan HANYA JSON valid tanpa markdown dengan struktur persis seperti berikut:
{
  "segments": [
    {
      "id": 1,
      "group_id": 1,
      "group_label": "Ringkasan singkat kalimat/topik grup ini",
      "take_number": 1,
      "start": 0.50,
      "end": 4.20,
      "transcript": "Teks yang diucapkan pada segmen ini",
      "is_fail": false,
      "selected": true,
      "reason": "Alasan singkat kenapa dipilih atau ditandai fail"
    }
  ]
}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: audioBase64
                  }
                },
                { text: prompt }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json'
          }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || 'Gagal memanggil Gemini API'
      });
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) {
      return res.status(500).json({ error: 'AI tidak mengembalikan hasil analisis.' });
    }

    let parsed;
    try {
      const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
      parsed = JSON.parse(cleaned);
    } catch (e) {
      return res.status(500).json({ error: 'Format respons AI tidak valid: ' + rawText.slice(0, 200) });
    }

    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Terjadi kesalahan pada server.' });
  }
}
