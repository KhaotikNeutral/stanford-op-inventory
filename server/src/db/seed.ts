import bcrypt from 'bcryptjs';
import { getDb, setSetting } from './database.js';
import { config } from '../config.js';

export function seedDatabaseIfEmpty(): void {
  const db = getDb();

  const existingSites = db.prepare('SELECT COUNT(*) as cnt FROM sites').get() as { cnt: number };
  if (existingSites.cnt > 0) {
    return;
  }

  // Default global settings
  const defaultSettings: Record<string, string> = {
    organization_name: 'Stanford Health Care · O&P Logistics',
    public_base_url: config.publicBaseUrl,
    default_alert_email: config.defaultAlertEmail,
    smtp_host: config.smtp.host,
    smtp_port: String(config.smtp.port),
    smtp_secure: String(config.smtp.secure),
    smtp_user: config.smtp.user,
    smtp_pass: config.smtp.pass,
    smtp_from: config.smtp.from,
    alert_grace_minutes: '10',
    alert_cooldown_hours: '24',
    suppress_alerts_with_open_order: 'true',
  };

  for (const [k, v] of Object.entries(defaultSettings)) {
    setSetting(k, v);
  }

  // Seed Stanford Health Care's 5 Bay Area Clinical Hubs
  const insertSite = db.prepare(
    `INSERT INTO sites (code, name, address, default_alert_email) VALUES (?, ?, ?, ?)`
  );
  const palSite = insertSite.run(
    'PAL',
    'Stanford Hospital — Palo Alto',
    '500 Pasteur Dr, Stanford, CA 94305',
    'paloalto-op-supply@stanfordhealthcare.org'
  );
  const rwcSite = insertSite.run(
    'RWC',
    'Stanford Medicine Outpatient Center — Redwood City',
    '450 Broadway St, Redwood City, CA 94063',
    'redwoodcity-op-supply@stanfordhealthcare.org'
  );
  const emvSite = insertSite.run(
    'EMV',
    'Stanford Health Care — Emeryville',
    '6121 Hollis St, Ste 900, Emeryville, CA 94608',
    'emeryville-op-supply@stanfordhealthcare.org'
  );
  const lgtSite = insertSite.run(
    'LGT',
    'Stanford Health Care — Los Gatos',
    '555 Knowles Dr, Ste 201, Los Gatos, CA 95032',
    'losgatos-op-supply@stanfordhealthcare.org'
  );
  const plvSite = insertSite.run(
    'PLV',
    'Stanford Health Care Tri-Valley — Pleasanton',
    '5725 W Las Positas Blvd, Ste 200, Pleasanton, CA 94588',
    'trivalley-op-supply@stanfordhealthcare.org'
  );

  const palId = Number(palSite.lastInsertRowid);
  const rwcId = Number(rwcSite.lastInsertRowid);
  const emvId = Number(emvSite.lastInsertRowid);
  const lgtId = Number(lgtSite.lastInsertRowid);
  const plvId = Number(plvSite.lastInsertRowid);

  // Seed Users across roles (Admin, Approver, Staff with 4-digit PINs)
  const insertUser = db.prepare(
    `INSERT INTO users (name, email, password_hash, role, site_id, pin_hash, has_pin)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const adminPass = bcrypt.hashSync('admin123', 10);
  const approverPass = bcrypt.hashSync('approve123', 10);
  const staffPass = bcrypt.hashSync('staff123', 10);

  const adminPin = bcrypt.hashSync('1001', 10);
  const approverPin = bcrypt.hashSync('2002', 10);
  const staffPin = bcrypt.hashSync('3003', 10);
  const rwcPin = bcrypt.hashSync('4004', 10);
  const emvPin = bcrypt.hashSync('5005', 10);

  const adminRes = insertUser.run(
    'Alex Rivera (Admin)',
    'admin@stanfordhealthcare.org',
    adminPass,
    'admin',
    palId,
    adminPin,
    1
  );
  const approverRes = insertUser.run(
    'Dr. Morgan Chen (Approver)',
    'approver@stanfordhealthcare.org',
    approverPass,
    'approver',
    rwcId,
    approverPin,
    1
  );
  const staffRes = insertUser.run(
    'Jordan Taylor (CPO Tech)',
    'staff@stanfordhealthcare.org',
    staffPass,
    'staff',
    palId,
    staffPin,
    1
  );
  insertUser.run(
    'Samira Patel (RWC Tech)',
    'rwc.tech@stanfordhealthcare.org',
    staffPass,
    'staff',
    rwcId,
    rwcPin,
    1
  );
  insertUser.run(
    'Devon Morales (East Bay Tech)',
    'emeryville.tech@stanfordhealthcare.org',
    staffPass,
    'staff',
    emvId,
    emvPin,
    1
  );

  const adminId = Number(adminRes.lastInsertRowid);
  const approverId = Number(approverRes.lastInsertRowid);
  const staffId = Number(staffRes.lastInsertRowid);

  // Seed 15 O&P Inventory Line Items distributed across all 5 Stanford Health Care Clinical Hubs
  const insertItem = db.prepare(`
    INSERT INTO inventory_items (
      site_id, title, product_number, manufacturer, vendor, unit_of_issue,
      type_of_brace, bin_location, on_hand_quantity, maximum_quantity, reorder_limit,
      unit_cost, qr_code, barcode_value, alert_email, alert_email_sent,
      reorder_date, last_restock_date, product_image, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const items = [
    // PAL — Stanford Hospital — Palo Alto (4 items)
    {
      site_id: palId,
      title: 'Freeflow AFO RT (Medium)',
      product_number: 'FF-AFO-R-M',
      manufacturer: 'Trulife',
      vendor: 'Cascade Orthopedic',
      unit_of_issue: 'EA',
      type_of_brace: 'AFO',
      bin_location: '500P O&P Lab · Rack A1',
      on_hand: 6,
      max_qty: 12,
      par: 4,
      cost: 84.5,
      qr: 'OP-PAL-0001',
      barcode: '2314539366',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-18',
      restock_date: '2026-11-24',
      notes: 'Carbon composite right-side AFO; verify heel height before dispensing.',
    },
    {
      site_id: palId,
      title: 'Freeflow AFO LT (Medium)',
      product_number: 'FF-AFO-L-M',
      manufacturer: 'Trulife',
      vendor: 'Cascade Orthopedic',
      unit_of_issue: 'EA',
      type_of_brace: 'AFO',
      bin_location: '500P O&P Lab · Rack A2',
      on_hand: 3,
      max_qty: 12,
      par: 4,
      cost: 84.5,
      qr: 'OP-PAL-0002',
      barcode: '5028208882',
      alert_email: '',
      sent: 1,
      reorder_date: '2026-12-10',
      restock_date: '2026-11-24',
      notes: 'Below par limit — auto-reorder queued for approval.',
    },
    {
      site_id: palId,
      title: 'Alpha Classic Gel Liner 6mm (Medium)',
      product_number: 'ALP-6M-STD',
      manufacturer: 'WillowWood',
      vendor: 'SPS',
      unit_of_issue: 'EA',
      type_of_brace: 'Liners & Sleeves',
      bin_location: '500P Prosthetics · Shelf C2',
      on_hand: 2,
      max_qty: 10,
      par: 3,
      cost: 195.0,
      qr: 'OP-PAL-0003',
      barcode: '7412998011',
      alert_email: 'prosthetics-lead@stanfordhealthcare.org',
      sent: 1,
      reorder_date: '2026-12-12',
      restock_date: '2026-11-15',
      notes: 'Mineral-oil gel cushioning liner; high monthly burn rate.',
    },
    {
      site_id: palId,
      title: 'Dacron Hook & Loop Strapping 1.5" (Black)',
      product_number: 'STR-150-BLK',
      manufacturer: 'Velcro Medical',
      vendor: 'Pel Supply',
      unit_of_issue: 'RO',
      type_of_brace: 'Fabrication Supplies',
      bin_location: '500P O&P Lab · Bin D1',
      on_hand: 5,
      max_qty: 15,
      par: 4,
      cost: 29.75,
      qr: 'OP-PAL-0004',
      barcode: '4490123344',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-20',
      restock_date: '2026-11-27',
      notes: '25-yard roll. Primary live par-trigger demo item — reduce by 1 to trigger alert & pending order.',
    },

    // RWC — Stanford Medicine Outpatient Center — Redwood City (4 items)
    {
      site_id: rwcId,
      title: 'Tamarack Flexure Joint Kit (75 Durometer)',
      product_number: 'TFJ-740-M',
      manufacturer: 'Becker Orthopedic',
      vendor: 'SPS',
      unit_of_issue: 'PR',
      type_of_brace: 'AFO',
      bin_location: 'Pavilion B Ortho · Bin B4',
      on_hand: 14,
      max_qty: 20,
      par: 6,
      cost: 42.0,
      qr: 'OP-RWC-0001',
      barcode: '8829104421',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-10-29',
      restock_date: '2026-11-04',
      notes: 'Standard pediatric/adult medium flexure joints with molding dummies.',
    },
    {
      site_id: rwcId,
      title: 'Copolymer Polypropylene Sheet 3/16" (Natural)',
      product_number: 'COPO-187-4896',
      manufacturer: 'Curbell Plastics',
      vendor: 'Direct',
      unit_of_issue: 'EA',
      type_of_brace: 'Fabrication Supplies',
      bin_location: 'RWC Fabrication Bay · Rack F1',
      on_hand: 9,
      max_qty: 16,
      par: 5,
      cost: 68.0,
      qr: 'OP-RWC-0002',
      barcode: '3301982231',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-02',
      restock_date: '2026-11-11',
      notes: '48" x 96" sheet; primary thermoforming stock for custom AFO/TLSO.',
    },
    {
      site_id: rwcId,
      title: 'Pediatric SMO Trimline Blank (Size 5–6)',
      product_number: 'SMO-PED-56',
      manufacturer: 'Surestep',
      vendor: 'Direct',
      unit_of_issue: 'PR',
      type_of_brace: 'Foot Orthotic',
      bin_location: 'Pavilion B Ortho · Bin A5',
      on_hand: 0,
      max_qty: 8,
      par: 2,
      cost: 112.0,
      qr: 'OP-RWC-0003',
      barcode: '6612094410',
      alert_email: '',
      sent: 1,
      reorder_date: '2026-12-13',
      restock_date: '2026-10-19',
      notes: 'Out of stock — urgent pediatric fitting next week.',
    },
    {
      site_id: rwcId,
      title: 'Boston Brace TLSO Module (Symmetric M)',
      product_number: 'BB-TLSO-SYM-M',
      manufacturer: 'Boston O&P',
      vendor: 'Direct',
      unit_of_issue: 'EA',
      type_of_brace: 'Spinal / TLSO',
      bin_location: 'Pavilion D Spine · Shelf S2',
      on_hand: 4,
      max_qty: 6,
      par: 2,
      cost: 245.0,
      qr: 'OP-RWC-0004',
      barcode: '9910443122',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-10-12',
      restock_date: '2026-10-22',
      notes: 'Pre-lined AliPlast spinal module.',
    },

    // EMV — Stanford Health Care — Emeryville (2 items)
    {
      site_id: emvId,
      title: 'Titanium 4-Hole Pyramid Adapter (Male)',
      product_number: 'TI-PYR-4H-M',
      manufacturer: 'Ottobock',
      vendor: 'Ottobock',
      unit_of_issue: 'EA',
      type_of_brace: 'Prosthetic Components',
      bin_location: 'Ste 900 Ortho Lab · Drawer P3',
      on_hand: 8,
      max_qty: 16,
      par: 4,
      cost: 138.0,
      qr: 'OP-EMV-0001',
      barcode: '1188230091',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-05',
      restock_date: '2026-11-12',
      notes: 'ISO 10328 rated up to 125kg.',
    },
    {
      site_id: emvId,
      title: 'Plaster Bandage Roll 4" x 5 yd (Fast Set)',
      product_number: 'PLB-405-FS',
      manufacturer: 'BSN Medical',
      vendor: 'Pel Supply',
      unit_of_issue: 'BX',
      type_of_brace: 'Fabrication Supplies',
      bin_location: 'Ste 900 Casting Rm · Cab 1',
      on_hand: 3,
      max_qty: 12,
      par: 4,
      cost: 36.5,
      qr: 'OP-EMV-0002',
      barcode: '1188230092',
      alert_email: '',
      sent: 1,
      reorder_date: '2026-12-11',
      restock_date: '2026-11-09',
      notes: '12 rolls per box; fast-setting Gypsona for negative casts.',
    },

    // LGT — Stanford Health Care — Los Gatos (2 items)
    {
      site_id: lgtId,
      title: 'Carbon Fiber Braid 4" (12K Sleeve)',
      product_number: 'CF-BRD-400',
      manufacturer: 'Fillauer',
      vendor: 'Fillauer',
      unit_of_issue: 'RO',
      type_of_brace: 'Fabrication Supplies',
      bin_location: 'Ste 201 Ortho Supply · Shelf B2',
      on_hand: 12,
      max_qty: 20,
      par: 5,
      cost: 165.0,
      qr: 'OP-LGT-0001',
      barcode: '5511002938',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-01',
      restock_date: '2026-11-14',
      notes: '12K braided carbon sleeve for composite layups.',
    },
    {
      site_id: lgtId,
      title: 'Post-Op Hinged Knee Brace (Universal)',
      product_number: 'PO-HKB-UNI',
      manufacturer: 'DonJoy',
      vendor: 'DJO Global',
      unit_of_issue: 'EA',
      type_of_brace: 'Knee Orthotic',
      bin_location: 'Ste 201 Sports Med · Bin K1',
      on_hand: 4,
      max_qty: 12,
      par: 4,
      cost: 128.0,
      qr: 'OP-LGT-0002',
      barcode: '5511002940',
      alert_email: '',
      sent: 1,
      reorder_date: '2026-12-14',
      restock_date: '2026-11-18',
      notes: 'At par limit — telescoping ROM brace for ACL/TKA recovery.',
    },

    // PLV — Stanford Health Care Tri-Valley — Pleasanton (3 items)
    {
      site_id: plvId,
      title: 'KAFO Drop-Lock Knee Joint Pair (Stainless)',
      product_number: 'DLK-SS-19MM',
      manufacturer: 'Becker Orthopedic',
      vendor: 'Cascade Orthopedic',
      unit_of_issue: 'PR',
      type_of_brace: 'KAFO',
      bin_location: 'Ste 200 Ortho Room · Aisle 1A',
      on_hand: 7,
      max_qty: 14,
      par: 4,
      cost: 154.0,
      qr: 'OP-PLV-0001',
      barcode: '5511002939',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-10-25',
      restock_date: '2026-11-03',
      notes: '3/4" upright drop-lock stainless steel joints.',
    },
    {
      site_id: plvId,
      title: 'Walker Boot CAM Tall (Large)',
      product_number: 'CAM-TALL-L',
      manufacturer: 'Ossur',
      vendor: 'Cascade Orthopedic',
      unit_of_issue: 'EA',
      type_of_brace: 'Foot & Ankle',
      bin_location: 'Ste 200 Fracture Care · Rack W3',
      on_hand: 11,
      max_qty: 16,
      par: 4,
      cost: 64.0,
      qr: 'OP-PLV-0002',
      barcode: '7741008821',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-08',
      restock_date: '2026-11-19',
      notes: 'High-top controlled ankle motion boot for acute fracture care.',
    },
    {
      site_id: plvId,
      title: 'Prefab Wrist-Hand Cock-Up Splint (Right M)',
      product_number: 'WHO-CU-R-M',
      manufacturer: 'Ossur',
      vendor: 'SPS',
      unit_of_issue: 'EA',
      type_of_brace: 'Upper Extremity',
      bin_location: 'Ste 200 Upper Limb · Bin H2',
      on_hand: 6,
      max_qty: 12,
      par: 3,
      cost: 38.0,
      qr: 'OP-PLV-0003',
      barcode: '7741008822',
      alert_email: '',
      sent: 0,
      reorder_date: '2026-11-04',
      restock_date: '2026-11-16',
      notes: 'Breathable aluminum-stay volar wrist orthosis.',
    },
  ];

  const seededImageByQr: Record<string, string> = {
    'OP-PAL-0001': 'device-images/freeflow-afo-rt.jpg',
    'OP-PAL-0002': 'device-images/freeflow-afo-lt.jpg',
    'OP-PAL-0003': 'device-images/alpha-gel-liner.jpg',
    'OP-PAL-0004': 'device-images/dacron-strapping.jpg',
    'OP-RWC-0001': 'device-images/tamarack-joint-kit.jpg',
    'OP-RWC-0002': 'device-images/copolymer-sheet.jpg',
    'OP-RWC-0003': 'device-images/pediatric-smo.jpg',
    'OP-RWC-0004': 'device-images/boston-tlso.jpg',
    'OP-EMV-0001': 'device-images/titanium-pyramid-adapter.jpg',
    'OP-EMV-0002': 'device-images/plaster-bandage-roll.jpg',
    'OP-LGT-0001': 'device-images/carbon-fiber-braid.jpg',
    'OP-LGT-0002': 'device-images/post-op-knee-brace.jpg',
    'OP-PLV-0001': 'device-images/kafo-drop-lock-joint.jpg',
    'OP-PLV-0003': 'device-images/wrist-cockup-splint.jpg',
  };

  const insertedIds: Record<string, number> = {};
  for (const it of items) {
    const res = insertItem.run(
      it.site_id,
      it.title,
      it.product_number,
      it.manufacturer,
      it.vendor,
      it.unit_of_issue,
      it.type_of_brace,
      it.bin_location,
      it.on_hand,
      it.max_qty,
      it.par,
      it.cost,
      it.qr,
      it.barcode,
      it.alert_email,
      it.sent,
      it.reorder_date,
      it.restock_date,
      seededImageByQr[it.qr] || '',
      it.notes
    );
    insertedIds[it.qr] = Number(res.lastInsertRowid);
  }

  // Seed sample Orders in the Central Approval Queue (Pending, Approved, Ordered)
  const insertOrder = db.prepare(`
    INSERT INTO orders (
      order_number, item_id, site_id, trigger_source, status,
      requested_quantity, approved_quantity, quantity_at_request, par_limit_at_request,
      vendor, unit_cost, estimated_total, requested_by_user_id, requested_by_name,
      reviewed_by_user_id, reviewed_by_name, reviewed_at, decision_notes, po_reference, ordered_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const o1 = insertOrder.run(
    'PO-2026-0101',
    insertedIds['OP-PAL-0002'],
    palId,
    'auto_par',
    'pending',
    9,
    null,
    3,
    4,
    'Cascade Orthopedic',
    84.5,
    760.5,
    staffId,
    'Jordan Taylor (CPO Tech) · QR Par Alert',
    null,
    null,
    null,
    '',
    '',
    null
  );

  const o2 = insertOrder.run(
    'PO-2026-0102',
    insertedIds['OP-PAL-0003'],
    palId,
    'auto_par',
    'pending',
    8,
    null,
    2,
    3,
    'SPS',
    195.0,
    1560.0,
    staffId,
    'Jordan Taylor (CPO Tech) · QR Par Alert',
    null,
    null,
    null,
    '',
    '',
    null
  );

  const o3 = insertOrder.run(
    'PO-2026-0103',
    insertedIds['OP-RWC-0003'],
    rwcId,
    'auto_par',
    'pending',
    8,
    null,
    0,
    2,
    'Direct',
    112.0,
    896.0,
    null,
    'Samira Patel (RWC Tech) · QR Par Alert',
    null,
    null,
    null,
    '',
    '',
    null
  );

  insertOrder.run(
    'PO-2026-0104',
    insertedIds['OP-EMV-0002'],
    emvId,
    'auto_par',
    'approved',
    9,
    9,
    3,
    4,
    'Pel Supply',
    36.5,
    328.5,
    null,
    'Devon Morales (East Bay Tech) · QR Par Alert',
    approverId,
    'Dr. Morgan Chen (Approver)',
    '2026-12-13 16:40:00',
    'Approved for standard monthly replenishment.',
    '',
    null
  );

  const o5 = insertOrder.run(
    'PO-2026-0105',
    insertedIds['OP-LGT-0002'],
    lgtId,
    'auto_par',
    'pending',
    8,
    null,
    4,
    4,
    'DJO Global',
    128.0,
    1024.0,
    null,
    'Los Gatos Ortho Team · QR Par Alert',
    null,
    null,
    null,
    '',
    '',
    null
  );

  insertOrder.run(
    'PO-2026-0100',
    insertedIds['OP-PAL-0001'],
    palId,
    'manual',
    'ordered',
    6,
    6,
    4,
    4,
    'Cascade Orthopedic',
    84.5,
    507.0,
    adminId,
    'Alex Rivera (Admin)',
    approverId,
    'Dr. Morgan Chen (Approver)',
    '2026-12-09 14:20:00',
    'Expedited shipping requested for 500P clinic.',
    'CO-88412',
    '2026-12-10 09:15:00'
  );

  // Seed initial Stock Transactions
  const insertTx = db.prepare(`
    INSERT INTO stock_transactions (
      item_id, site_id, user_id, actor_name, action_type,
      previous_quantity, new_quantity, delta, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTx.run(
    insertedIds['OP-PAL-0002'],
    palId,
    staffId,
    'Jordan Taylor (CPO Tech)',
    'qr_update',
    5,
    3,
    -2,
    'Dispensed for afternoon 500P clinic fittings (QR scan)'
  );
  insertTx.run(
    insertedIds['OP-PAL-0003'],
    palId,
    staffId,
    'Jordan Taylor (CPO Tech)',
    'qr_update',
    4,
    2,
    -2,
    'Issued to transtibial prosthetic build #442'
  );
  insertTx.run(
    insertedIds['OP-RWC-0003'],
    rwcId,
    null,
    'Samira Patel (RWC Tech)',
    'qr_update',
    2,
    0,
    -2,
    'Final pairs pulled for Redwood City pediatric SMO delivery'
  );
  insertTx.run(
    insertedIds['OP-LGT-0002'],
    lgtId,
    null,
    'Devon Morales (East Bay Tech)',
    'qr_update',
    5,
    4,
    -1,
    'Issued in Los Gatos Sports Med clinic (reached par limit)'
  );
  insertTx.run(
    insertedIds['OP-PAL-0001'],
    palId,
    adminId,
    'Alex Rivera (Admin)',
    'restock',
    2,
    6,
    4,
    'Received shipment from Cascade Orthopedic'
  );

  // Seed corresponding Email Alert Logs
  const insertAlert = db.prepare(`
    INSERT INTO email_alerts (
      item_id, order_id, site_id, recipient_email, subject,
      body_text, body_html, delivery_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAlert.run(
    insertedIds['OP-PAL-0002'],
    Number(o1.lastInsertRowid),
    palId,
    'paloalto-op-supply@stanfordhealthcare.org',
    '[LOW STOCK ALERT] Freeflow AFO LT (Medium) reached par limit (3 / 4 EA) — Palo Alto',
    'Item: Freeflow AFO LT (Medium) (FF-AFO-L-M)\nSite: Stanford Hospital — Palo Alto\nOn-hand: 3 EA (Par limit: 4, Max: 12)\nSuggested Reorder Qty: 9 EA\nOrder #PO-2026-0101 is awaiting approval.',
    `<div style="font-family:sans-serif;max-width:560px"><h2>Low Stock Par Alert</h2><p><strong>Freeflow AFO LT (Medium)</strong> (<code>FF-AFO-L-M</code>) at <strong>Stanford Hospital — Palo Alto</strong> has dropped to <strong>3 EA</strong> (par limit: 4).</p><p>Order <strong>PO-2026-0101</strong> (9 EA from Cascade Orthopedic) has been queued for approval.</p></div>`,
    'logged_preview'
  );
  insertAlert.run(
    insertedIds['OP-PAL-0003'],
    Number(o2.lastInsertRowid),
    palId,
    'prosthetics-lead@stanfordhealthcare.org',
    '[LOW STOCK ALERT] Alpha Classic Gel Liner 6mm (Medium) reached par limit (2 / 3 EA) — Palo Alto',
    'Item: Alpha Classic Gel Liner 6mm (Medium) (ALP-6M-STD)\nSite: Stanford Hospital — Palo Alto\nOn-hand: 2 EA (Par limit: 3, Max: 10)\nSuggested Reorder Qty: 8 EA\nOrder #PO-2026-0102 is awaiting approval.',
    `<div style="font-family:sans-serif;max-width:560px"><h2>Low Stock Par Alert</h2><p><strong>Alpha Classic Gel Liner 6mm (Medium)</strong> (<code>ALP-6M-STD</code>) at <strong>Stanford Hospital — Palo Alto</strong> has dropped to <strong>2 EA</strong> (par limit: 3).</p><p>Order <strong>PO-2026-0102</strong> (8 EA from SPS) has been queued for approval.</p></div>`,
    'logged_preview'
  );
  insertAlert.run(
    insertedIds['OP-RWC-0003'],
    Number(o3.lastInsertRowid),
    rwcId,
    'redwoodcity-op-supply@stanfordhealthcare.org',
    '[OUT OF STOCK ALERT] Pediatric SMO Trimline Blank (Size 5–6) is at 0 PR — Redwood City',
    'Item: Pediatric SMO Trimline Blank (Size 5–6) (SMO-PED-56)\nSite: Stanford Medicine Outpatient Center — Redwood City\nOn-hand: 0 PR (Par limit: 2, Max: 8)\nSuggested Reorder Qty: 8 PR\nOrder #PO-2026-0103 is awaiting approval.',
    `<div style="font-family:sans-serif;max-width:560px"><h2>Out of Stock Alert</h2><p><strong>Pediatric SMO Trimline Blank (Size 5–6)</strong> (<code>SMO-PED-56</code>) at <strong>Stanford Medicine Outpatient Center — Redwood City</strong> is at <strong>0 PR</strong>.</p><p>Order <strong>PO-2026-0103</strong> (8 PR from Direct) has been queued for approval.</p></div>`,
    'logged_preview'
  );
  insertAlert.run(
    insertedIds['OP-LGT-0002'],
    Number(o5.lastInsertRowid),
    lgtId,
    'losgatos-op-supply@stanfordhealthcare.org',
    '[LOW STOCK ALERT] Post-Op Hinged Knee Brace (Universal) reached par limit (4 / 4 EA) — Los Gatos',
    'Item: Post-Op Hinged Knee Brace (Universal) (PO-HKB-UNI)\nSite: Stanford Health Care — Los Gatos\nOn-hand: 4 EA (Par limit: 4, Max: 12)\nSuggested Reorder Qty: 8 EA\nOrder #PO-2026-0105 is awaiting approval.',
    `<div style="font-family:sans-serif;max-width:560px"><h2>Low Stock Par Alert</h2><p><strong>Post-Op Hinged Knee Brace (Universal)</strong> (<code>PO-HKB-UNI</code>) at <strong>Stanford Health Care — Los Gatos</strong> has reached <strong>4 EA</strong> (par limit: 4).</p><p>Order <strong>PO-2026-0105</strong> (8 EA from DJO Global) has been queued for approval.</p></div>`,
    'logged_preview'
  );
}

// Allow running directly via `npm run seed`
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  seedDatabaseIfEmpty();
  console.log('Database seeded successfully with Stanford Health Care 5 clinical hubs.');
}
