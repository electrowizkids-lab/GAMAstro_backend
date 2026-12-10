// Chalao: npm run seed
// NAMOONA data: yeh products, daam aur stock sirf testing ke liye hain. Asli maal admin dashboard se daalo.
import { pool } from '../src/db.js';

const categories = [
  ['puja-kits', 'पूजा किट', 'Puja kits', 1],
  ['dhoop-deep', 'धूप और दीप', 'Dhoop and diya', 2],
  ['mala-rudraksha', 'माला और रुद्राक्ष', 'Mala and rudraksha', 3],
];

const products = [
  ['satyanarayan-puja-kit', 'puja-kits', 'सत्यनारायण पूजा किट', 'Satyanarayan puja kit', 59900, 69900, 25,
    'कथा और पूजा की पूरी सामग्री एक डिब्बे में, विधि की पर्ची के साथ।', 'Everything for the katha and puja in one box, with a printed vidhi sheet.'],
  ['griha-pravesh-kit', 'puja-kits', 'गृह प्रवेश पूजा किट', 'Griha pravesh puja kit', 89900, 99900, 15,
    'नए घर की पूजा के लिए कलश, रोली, मौली और हवन सामग्री।', 'Kalash, roli, mauli and havan samagri for the first puja in a new home.'],
  ['navgrah-shanti-kit', 'puja-kits', 'नवग्रह शांति पूजा किट', 'Navgrah shanti puja kit', 74900, null, 20,
    'नौ ग्रहों की पूजा के लिए अलग-अलग पोटली में सामग्री।', 'Samagri for all nine grahas, packed in separate labelled pouches.'],
  ['daily-puja-kit', 'puja-kits', 'रोज़ की पूजा किट (30 दिन)', 'Daily puja kit (30 days)', 34900, 39900, 40,
    'एक महीने की धूप, बाती, कपूर, रोली और चावल।', 'A month of dhoop, cotton wicks, kapoor, roli and akshat.'],
  ['havan-samagri-500g', 'dhoop-deep', 'हवन सामग्री 500 ग्राम', 'Havan samagri 500 g', 19900, null, 60,
    'जड़ी-बूटियों से बनी हवन सामग्री, बिना रंग और सुगंध मिलाए।', 'Herbal havan samagri with no added colour or fragrance.'],
  ['peetal-diya-pair', 'dhoop-deep', 'पीतल का दीया (जोड़ा)', 'Brass diya (pair)', 29900, 34900, 30,
    'ठोस पीतल के दो दीये, रोज़ की आरती के लिए।', 'Two solid brass diyas for the daily aarti.'],
  ['tulsi-mala-108', 'mala-rudraksha', 'तुलसी माला, 108 मनके', 'Tulsi mala, 108 beads', 24900, null, 35,
    'जप के लिए तुलसी की लकड़ी की माला।', 'A tulsi wood mala for japa.'],
  ['panchmukhi-rudraksha', 'mala-rudraksha', 'पंचमुखी रुद्राक्ष', 'Five-mukhi rudraksha', 49900, null, 20,
    'एक पंचमुखी रुद्राक्ष, धागे के साथ।', 'A single five-mukhi rudraksha bead with thread.'],
];

for (const [slug, nameHi, nameEn, sort] of categories) {
  await pool.query(
    'INSERT INTO categories (slug, name_hi, name_en, sort_order) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE sort_order = VALUES(sort_order)',
    [slug, nameHi, nameEn, sort]
  );
}
const [cats] = await pool.query('SELECT id, slug FROM categories');
const catId = Object.fromEntries(cats.map((c) => [c.slug, c.id]));

for (const [slug, cat, nameHi, nameEn, price, mrp, stock, descHi, descEn] of products) {
  await pool.query(
    `INSERT IGNORE INTO products (slug, category_id, name_hi, name_en, price_paise, mrp_paise, stock, desc_hi, desc_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [slug, catId[cat], nameHi, nameEn, price, mrp, stock, descHi, descEn]
  );
}
console.log(`Namoona data daal diya: ${categories.length} categories, ${products.length} products.`);
await pool.end();
