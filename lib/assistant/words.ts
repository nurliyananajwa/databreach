import type { Topic } from "./answers";

// What the assistant says, in English and Malay. The names of the breach types and data
// sets stay as they are on the form, so the person can find the same words there.

export type Lang = "en" | "ms";

const MALAY = new Set("yang saya kami kita dia mereka dan di ke dari daripada telah sudah dah kena tak tidak bukan ada apa siapa bila mana kenapa bagaimana macam berapa boleh perlu untuk dengan pada kepada itu ini ni tu oleh semalam tadi sahaja je lepas salah hantar terhantar hilang dicuri curi orang pelanggan syarikat pejabat pekerja maklumat betul terima kasih hai helo selamat akan jika kalau atau juga lagi sebab dalam luar".split(" "));
const ENGLISH = new Set("the a an to of is was were are i my we our you your it its he she they what who when where why how do does did can could should will and with for by in on at from this that not have has had been be if or hello hi thanks thank yes no someone".split(" "));

/** The language of a message, by its small common words. With no clue it stays as it was. */
export function languageOf(message: string, before: Lang): Lang {
  let ms = 0, en = 0;
  for (const w of message.toLowerCase().match(/[a-z]+/g) ?? []) { if (MALAY.has(w)) ms++; else if (ENGLISH.has(w)) en++; }
  return ms > en ? "ms" : en > ms ? "en" : before;
}

const en = {
  askWhen: "When did you or the business find out? For example \"today 10:30am\" or \"yesterday 3pm\".",
  justNow: "Just now",
  sounds: (sets: string) => `Which data was involved? It sounds like ${sets}.`,
  whichData: "Which data was involved? Pick one, or skip this if you don't know.",
  yesSets: (sets: string) => `Yes, ${sets}`,
  and: "and",
  notSure: "I'm not sure",
  askDone: "Last one: what have you done about it so far, if anything?",
  nothingYet: "Nothing yet",
  verySure: "I'm quite sure, but please check. Is that right?",
  lessSure: "I'm not certain, so please check. Is that right?",
  looksLike: (type: string) => `This looks like "${type}".`,
  looksOther: "This doesn't seem to fit the main kinds of breach, so I'd put it under \"Other\".",
  right: "Yes, that's right",
  showAll: "No, show all kinds",
  unsureType: "I'm not sure what kind of breach this is. These are the closest. Which one fits?",
  allKinds: "Show all kinds",
  whichKind: "Which kind fits best?",
  noProblem: "No problem. Which kind fits best?",
  finish: "Thank you. The report form is filled in. Please check it, change anything that's wrong, then press Send report. I can't send it for you.",
  checkForm: "Check the form",
  more: "Tell me a little more. What happened, and to which data?",
  back: "Back to your report.",
  full: "The description is full (4,000 characters). Please shorten it in the form.",
  added: "I added that to the description. Please check the form before you send it.",
  got: (when: string) => `Got it: ${when}.`,
  start: "OK. What happened? For example \"I sent the payroll file to the wrong client\".",
  hid: "I hid something that looked like real personal data. Please describe the data instead, for example \"the client's phone number\".",
  half: "Is that in the morning or the afternoon?",
  time: "About what time was that? For example \"3pm\".",
  future: "That time hasn't come yet. When did you or the business find out?",
  unread: "Sorry, I couldn't read that as a date and time. Try \"today 10:30am\", or set it in the form.",
  ticked: (sets: string) => `I ticked ${sets}.`,
  noSet: "I couldn't match that to a data set. Pick one of these, or skip it.",
  done: "Done so far",
  didYouMean: "I'm not sure I understood. Did you mean one of these?",
  wantReport: "I want to report a breach",
};

const ms: typeof en = {
  askWhen: "Bila anda atau syarikat mula tahu? Contohnya \"hari ini 10:30 pagi\" atau \"semalam 3 petang\".",
  justNow: "Baru tadi",
  sounds: (sets) => `Data mana yang terlibat? Bunyinya seperti ${sets}.`,
  whichData: "Data mana yang terlibat? Pilih satu, atau langkau jika anda tidak tahu.",
  yesSets: (sets) => `Ya, ${sets}`,
  and: "dan",
  notSure: "Saya tidak pasti",
  askDone: "Soalan terakhir: apa yang anda sudah buat setakat ini, jika ada?",
  nothingYet: "Belum buat apa-apa",
  verySure: "Saya agak yakin, tetapi sila semak. Betul?",
  lessSure: "Saya kurang pasti, jadi sila semak. Betul?",
  looksLike: (type) => `Ini nampak seperti "${type}".`,
  looksOther: "Ini tidak begitu sesuai dengan jenis yang utama, jadi saya cadangkan \"Other\".",
  right: "Ya, betul",
  showAll: "Bukan, tunjuk semua jenis",
  unsureType: "Saya tidak pasti ini jenis yang mana. Ini yang paling hampir. Yang mana satu sesuai?",
  allKinds: "Tunjuk semua jenis",
  whichKind: "Jenis mana yang paling sesuai?",
  noProblem: "Tidak mengapa. Jenis mana yang paling sesuai?",
  finish: "Terima kasih. Borang laporan sudah diisi. Sila semak, betulkan apa yang salah, kemudian tekan Send report. Saya tidak boleh hantar bagi pihak anda.",
  checkForm: "Semak borang",
  more: "Ceritakan sedikit lagi. Apa yang berlaku, dan data mana yang terlibat?",
  back: "Kembali ke laporan anda.",
  full: "Ruang penerangan sudah penuh (4,000 aksara). Sila pendekkan di dalam borang.",
  added: "Saya sudah tambah pada penerangan. Sila semak borang sebelum hantar.",
  got: (when) => `Baik: ${when}.`,
  start: "Baik. Apa yang berlaku? Contohnya \"Saya terhantar fail gaji kepada pelanggan yang salah\".",
  hid: "Saya sembunyikan sesuatu yang nampak seperti data peribadi sebenar. Sila terangkan jenis data sahaja, contohnya \"nombor telefon pelanggan\".",
  half: "Pagi atau petang?",
  time: "Lebih kurang pukul berapa? Contohnya \"3 petang\".",
  future: "Masa itu belum tiba. Bila anda atau syarikat mula tahu?",
  unread: "Maaf, saya tidak dapat baca tarikh dan masa itu. Cuba \"hari ini 10:30 pagi\", atau isi di dalam borang.",
  ticked: (sets) => `Saya sudah tandakan ${sets}.`,
  noSet: "Saya tidak jumpa set data itu. Pilih satu daripada ini, atau langkau.",
  done: "Tindakan setakat ini",
  didYouMean: "Saya kurang faham. Adakah anda maksudkan salah satu daripada ini?",
  wantReport: "Saya mahu lapor kebocoran data",
};

export const WORDS: Record<Lang, typeof en> = { en, ms };

/** The checked answers in Malay: the same facts and sources as answers.ts, nothing added. */
export const ANSWERS_MS: Record<Topic, { ask?: string; text: string; link?: string }> = {
  greeting: { text: "Hai! Ceritakan apa yang berlaku dengan kata-kata anda sendiri, dan saya akan bantu anda tulis laporan. Anda juga boleh tanya soalan tentang kebocoran data." },
  thanks: { text: "Sama-sama. Saya ada di sini jika anda perlukan apa-apa lagi." },
  about_bot: { ask: "Apa yang anda boleh buat?", text: "Saya pembantu AI sistem ini, dalam versi percubaan. Saya baca apa yang anda tulis, cadangkan jenis kebocoran data dan bantu anda isi laporan. Saya juga ada jawapan untuk soalan biasa tentang kebocoran data. Saya bukan manusia atau ChatGPT, dan saya boleh silap, jadi sila semak cadangan saya." },
  how_to_report: { ask: "Bagaimana hendak melapor?", text: "Beritahu sahaja apa yang berlaku, contohnya \"Saya terhantar fail gaji kepada pelanggan yang salah\". Saya akan tanya apa yang belum ada dan isi borang. Anda semak dan tekan Send report." },
  what_is_breach: { ask: "Apa itu kebocoran data?", text: "Pelanggaran data peribadi ialah apa-apa yang menyebabkan, atau mungkin menyebabkan, data peribadi dilanggar, hilang, disalah guna atau dilihat tanpa kebenaran. Ia boleh berlaku secara tidak sengaja. Contohnya: e-mel dihantar kepada orang yang salah, laptop atau fail kertas hilang, akaun digodam, atau borang ditinggalkan di tempat orang lain boleh baca." },
  personal_data: { ask: "Apa itu data peribadi?", text: "Maklumat tentang seseorang yang boleh dikenal pasti daripadanya, seperti nama, nombor IC, nombor telefon, alamat, e-mel, gambar atau nombor akaun bank. Jika anda tidak pasti, laporkan sahaja dan Compliance Officer akan semak." },
  sensitive_data: { ask: "Apa itu data sensitif?", text: "Data peribadi tentang kesihatan fizikal atau mental seseorang, pandangan politik, kepercayaan agama, kesalahan jenayah, atau data biometrik seperti cap jari. Kebocoran yang melibatkannya dianggap lebih serius." },
  unsure_report: { ask: "Perlu lapor jika tidak pasti?", text: "Ya, sila laporkan. Anda tidak perlukan bukti atau semua butiran. Tidak mengapa jika laporan itu rupa-rupanya bukan apa-apa, tetapi laporan yang lewat boleh melanggar had 72 jam. Compliance Officer akan semak." },
  first_steps: { ask: "Apa yang perlu dibuat dahulu?", text: "Laporkan sekarang, kemudian halang keadaan daripada menjadi lebih teruk jika selamat. Putuskan komputer yang terjejas daripada rangkaian. Minta akaun yang hilang atau disalah guna disekat. Hentikan punca kebocoran, dan lihat jika data boleh didapatkan semula, contohnya dengan menarik balik e-mel. Jangan padam apa-apa yang menunjukkan apa yang berlaku, dan beritahu Compliance Officer apa yang anda sudah buat." },
  deadline: { ask: "Berapa lama masa yang ada?", text: "Jika Pesuruhjaya perlu dimaklumkan, ia mesti dibuat dalam masa 72 jam. Sistem ini mengira dari masa syarikat mula tahu, jadi sila lapor segera. Orang yang terjejas dimaklumkan dalam masa 7 hari selepas itu, dan butiran yang belum lengkap boleh menyusul dalam masa 30 hari." },
  notify_commissioner: { ask: "Siapa beritahu Pesuruhjaya?", text: "Compliance Officer memutuskan sama ada Pesuruhjaya Perlindungan Data Peribadi perlu dimaklumkan, dan Manager meluluskan notis sebelum dihantar. Anda tidak perlu hubungi Pesuruhjaya sendiri. Bukan semua kebocoran perlu dimaklumkan, hanya yang menyebabkan atau mungkin menyebabkan kemudaratan ketara." },
  notify_people: { ask: "Adakah orang yang terjejas diberitahu?", text: "Mereka mesti dimaklumkan jika kebocoran itu mungkin menyebabkan kemudaratan ketara kepada mereka, tidak lewat daripada 7 hari selepas Pesuruhjaya dimaklumkan. Compliance Officer akan uruskan, jadi sila semak dengan mereka sebelum anda hubungi sesiapa." },
  harm: { ask: "Apa itu kemudaratan ketara?", text: "Kebocoran dianggap ketara jika data itu boleh membawa kepada kecederaan fizikal, kerugian kewangan atau kerosakan harta atau rekod kredit, boleh disalah guna untuk perkara yang salah di sisi undang-undang, bersifat sensitif, atau boleh digabungkan untuk penipuan identiti. Lebih daripada 1,000 orang terjejas juga dikira. Compliance Officer yang menilai, bukan saya." },
  penalty: { ask: "Apa hukumannya?", text: "Syarikat yang wajib memaklumkan Pesuruhjaya tetapi tidak berbuat demikian boleh didenda sehingga RM250,000, atau dipenjara sehingga dua tahun, atau kedua-duanya." },
  pdpa: { ask: "Apa itu PDPA?", text: "Akta Perlindungan Data Peribadi 2010 (Akta 709) ialah undang-undang Malaysia tentang cara syarikat mengendalikan data peribadi. Sejak 1 Jun 2025, seksyen 12B mewajibkan syarikat memaklumkan Pesuruhjaya tentang pelanggaran data peribadi yang boleh menyebabkan kemudaratan ketara." },
  after_sending: { ask: "Apa berlaku selepas saya lapor?", text: "Compliance Officer dimaklumkan serta-merta. Mereka semak data mana yang terdedah, nilai kemudaratan dan putuskan siapa yang perlu diberitahu. Anda boleh ikuti setiap langkah di My reports, dan mereka mungkin beri anda tugasan.", link: "Buka My reports" },
  follow_report: { ask: "Di mana saya boleh lihat laporan saya?", text: "My reports menyenaraikan setiap kebocoran yang anda laporkan dan langkahnya sekarang. Saya tidak boleh lihat laporan anda dari sembang ini.", link: "Buka My reports" },
  change_report: { ask: "Boleh ubah laporan yang sudah dihantar?", text: "Anda tidak boleh ubah atau padam laporan selepas dihantar, kerana rekod mesti kekal lengkap. Beritahu Compliance Officer apa yang perlu dibetulkan. Jika belum dihantar, ubah apa sahaja di dalam borang." },
  in_trouble: { ask: "Adakah saya akan dikenakan tindakan?", text: "Saya tidak boleh kata bagaimana syarikat anda akan uruskannya. Yang paling membantu ialah melapor dengan cepat, kerana itu memberi paling banyak masa untuk melindungi orang. Nama anda direkodkan bersama laporan, jadi ia bukan tanpa nama." },
  chat_privacy: { ask: "Adakah sembang ini sulit?", text: "Sembang ini berjalan dalam pelayar anda. Apa yang anda taip di sini tidak disimpan dan tidak dihantar kepada mana-mana syarikat AI. Hanya laporan disimpan, di dalam sistem ini, apabila anda tekan Send report. Walaupun begitu, sila terangkan data itu dan jangan tampal nama, nombor IC atau nombor telefon sebenar." },
  legal_advice: { ask: "Adakah ini nasihat undang-undang?", text: "Tidak, saya tidak boleh beri nasihat undang-undang. Saya hanya terangkan cara sistem ini berfungsi dan apa yang dinyatakan dalam garis panduan Pesuruhjaya. Sila tanya Compliance Officer tentang soalan undang-undang." },
  records: { ask: "Berapa lama laporan disimpan?", text: "Setiap kebocoran direkodkan dalam daftar pelanggaran data, termasuk yang tidak perlu dimaklumkan kepada sesiapa. Ia mesti disimpan sekurang-kurangnya dua tahun, jadi insiden tidak boleh dipadam sebelum itu." },
  off_topic: { text: "Saya hanya boleh bantu tentang kebocoran data dan sistem ini. Ceritakan apa yang berlaku, atau tanya salah satu daripada ini." },
};
