import { compressImageFileToDataUrl } from './api';
import type {
  AppSettings,
  AuthUser,
  EmailAlertRecord,
  InventoryItem,
  OrderRecord,
  OrderStatus,
  PendingParAlertRecord,
  QuantityStatus,
  Site,
  StockTransaction,
  UserAccount,
  UserRole,
} from './types';

const STORAGE_KEY = 'shc_op_inventory_static_v1';
const SESSION_KEY = 'shc_op_inventory_session_v1';

const SEEDED_DEVICE_IMAGES: Record<string, string> = {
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

interface MockUserRecord extends UserAccount {
  password: string;
  pin: string;
}

interface MockItemRecord {
  id: number;
  site_id: number;
  title: string;
  product_number: string;
  manufacturer: string;
  vendor: string;
  unit_of_issue: string;
  type_of_brace: string;
  bin_location: string;
  on_hand_quantity: number;
  maximum_quantity: number;
  reorder_limit: number;
  unit_cost: number;
  qr_code: string;
  barcode_value: string;
  alert_email: string;
  alert_email_sent: number;
  last_alert_sent_at?: string | null;
  reorder_date: string | null;
  last_restock_date: string | null;
  product_image: string;
  notes: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface MockPendingAlertRecord {
  item_id: number;
  scheduled_send_at: string;
  triggered_by_user_id: number | null;
  triggered_by_name: string;
  created_at: string;
  updated_at: string;
}

interface MockOrderRecord {
  id: number;
  order_number: string;
  item_id: number;
  site_id: number;
  trigger_source: 'auto_par' | 'manual';
  status: OrderStatus;
  requested_quantity: number;
  approved_quantity: number | null;
  received_quantity: number | null;
  quantity_at_request: number;
  par_limit_at_request: number;
  vendor: string;
  unit_cost: number;
  estimated_total: number;
  requested_by_user_id: number | null;
  requested_by_name: string;
  reviewed_by_user_id: number | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  decision_notes: string;
  po_reference: string;
  ordered_at: string | null;
  received_at: string | null;
  created_at: string;
  updated_at: string;
}

interface MockState {
  sites: Site[];
  users: MockUserRecord[];
  items: MockItemRecord[];
  orders: MockOrderRecord[];
  transactions: StockTransaction[];
  alerts: EmailAlertRecord[];
  pendingAlerts?: MockPendingAlertRecord[];
  settings: AppSettings & { smtp_pass?: string };
  seededImagesMigrated?: boolean;
  nextSiteId: number;
  nextUserId: number;
  nextItemId: number;
  nextOrderId: number;
  nextOrderSeq: number;
  nextTxId: number;
  nextAlertId: number;
}

function getDefaultPublicBaseUrl(): string {
  if (typeof window === 'undefined') {
    return 'https://khaotikneutral.github.io/stanford-op-inventory';
  }
  const cleanPath = window.location.pathname.replace(/\/+$/, '').replace(/\/index\.html$/, '');
  return `${window.location.origin}${cleanPath}`;
}

function nowSql(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function createInitialState(): MockState {
  const ts = '2026-12-13 15:10:00';
  return {
    sites: [
      {
        id: 1,
        code: 'PAL',
        name: 'Stanford Hospital — Palo Alto',
        address: '500 Pasteur Dr, Stanford, CA 94305',
        default_alert_email: 'paloalto-op-supply@stanfordhealthcare.org',
        is_active: 1,
        created_at: ts,
      },
      {
        id: 2,
        code: 'RWC',
        name: 'Stanford Medicine Outpatient Center — Redwood City',
        address: '450 Broadway St, Redwood City, CA 94063',
        default_alert_email: 'redwoodcity-op-supply@stanfordhealthcare.org',
        is_active: 1,
        created_at: ts,
      },
      {
        id: 3,
        code: 'EMV',
        name: 'Stanford Health Care — Emeryville',
        address: '6121 Hollis St, Ste 900, Emeryville, CA 94608',
        default_alert_email: 'emeryville-op-supply@stanfordhealthcare.org',
        is_active: 1,
        created_at: ts,
      },
      {
        id: 4,
        code: 'LGT',
        name: 'Stanford Health Care — Los Gatos',
        address: '555 Knowles Dr, Ste 201, Los Gatos, CA 95032',
        default_alert_email: 'losgatos-op-supply@stanfordhealthcare.org',
        is_active: 1,
        created_at: ts,
      },
      {
        id: 5,
        code: 'PLV',
        name: 'Stanford Health Care Tri-Valley — Pleasanton',
        address: '5725 W Las Positas Blvd, Ste 200, Pleasanton, CA 94588',
        default_alert_email: 'trivalley-op-supply@stanfordhealthcare.org',
        is_active: 1,
        created_at: ts,
      },
    ],
    users: [
      {
        id: 1,
        name: 'Alex Rivera (Admin)',
        email: 'admin@stanfordhealthcare.org',
        password: 'admin123',
        role: 'admin',
        site_id: 1,
        pin: '1001',
        has_pin: 1,
        is_active: 1,
        created_at: ts,
      },
      {
        id: 2,
        name: 'Dr. Morgan Chen (Approver)',
        email: 'approver@stanfordhealthcare.org',
        password: 'approve123',
        role: 'approver',
        site_id: 2,
        pin: '2002',
        has_pin: 1,
        is_active: 1,
        created_at: ts,
      },
      {
        id: 3,
        name: 'Jordan Taylor (CPO Tech)',
        email: 'staff@stanfordhealthcare.org',
        password: 'staff123',
        role: 'staff',
        site_id: 1,
        pin: '3003',
        has_pin: 1,
        is_active: 1,
        created_at: ts,
      },
      {
        id: 4,
        name: 'Samira Patel (RWC Tech)',
        email: 'rwc.tech@stanfordhealthcare.org',
        password: 'staff123',
        role: 'staff',
        site_id: 2,
        pin: '4004',
        has_pin: 1,
        is_active: 1,
        created_at: ts,
      },
      {
        id: 5,
        name: 'Devon Morales (East Bay Tech)',
        email: 'emeryville.tech@stanfordhealthcare.org',
        password: 'staff123',
        role: 'staff',
        site_id: 3,
        pin: '5005',
        has_pin: 1,
        is_active: 1,
        created_at: ts,
      },
    ],
    items: [
      {
        id: 1,
        site_id: 1,
        title: 'Freeflow AFO RT (Medium)',
        product_number: 'FF-AFO-R-M',
        manufacturer: 'Trulife',
        vendor: 'Cascade Orthopedic',
        unit_of_issue: 'EA',
        type_of_brace: 'AFO',
        bin_location: '500P O&P Lab · Rack A1',
        on_hand_quantity: 6,
        maximum_quantity: 12,
        reorder_limit: 4,
        unit_cost: 84.5,
        qr_code: 'OP-PAL-0001',
        barcode_value: '2314539366',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-18',
        last_restock_date: '2026-11-24',
        product_image: '',
        notes: 'Carbon composite right-side AFO; verify heel height before dispensing.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 2,
        site_id: 1,
        title: 'Freeflow AFO LT (Medium)',
        product_number: 'FF-AFO-L-M',
        manufacturer: 'Trulife',
        vendor: 'Cascade Orthopedic',
        unit_of_issue: 'EA',
        type_of_brace: 'AFO',
        bin_location: '500P O&P Lab · Rack A2',
        on_hand_quantity: 3,
        maximum_quantity: 12,
        reorder_limit: 4,
        unit_cost: 84.5,
        qr_code: 'OP-PAL-0002',
        barcode_value: '5028208882',
        alert_email: '',
        alert_email_sent: 1,
        reorder_date: '2026-12-10',
        last_restock_date: '2026-11-24',
        product_image: '',
        notes: 'Below par limit — auto-reorder queued for approval.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 3,
        site_id: 1,
        title: 'Alpha Classic Gel Liner 6mm (Medium)',
        product_number: 'ALP-6M-STD',
        manufacturer: 'WillowWood',
        vendor: 'SPS',
        unit_of_issue: 'EA',
        type_of_brace: 'Liners & Sleeves',
        bin_location: '500P Prosthetics · Shelf C2',
        on_hand_quantity: 2,
        maximum_quantity: 10,
        reorder_limit: 3,
        unit_cost: 195.0,
        qr_code: 'OP-PAL-0003',
        barcode_value: '7412998011',
        alert_email: 'prosthetics-lead@stanfordhealthcare.org',
        alert_email_sent: 1,
        reorder_date: '2026-12-12',
        last_restock_date: '2026-11-15',
        product_image: '',
        notes: 'Mineral-oil gel cushioning liner; high monthly burn rate.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 4,
        site_id: 1,
        title: 'Dacron Hook & Loop Strapping 1.5" (Black)',
        product_number: 'STR-150-BLK',
        manufacturer: 'Velcro Medical',
        vendor: 'Pel Supply',
        unit_of_issue: 'RO',
        type_of_brace: 'Fabrication Supplies',
        bin_location: '500P O&P Lab · Bin D1',
        on_hand_quantity: 5,
        maximum_quantity: 15,
        reorder_limit: 4,
        unit_cost: 29.75,
        qr_code: 'OP-PAL-0004',
        barcode_value: '4490123344',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-20',
        last_restock_date: '2026-11-27',
        product_image: '',
        notes: '25-yard roll. Reduce by 1 to trigger automatic par alert & pending order!',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 5,
        site_id: 2,
        title: 'Tamarack Flexure Joint Kit (75 Durometer)',
        product_number: 'TFJ-740-M',
        manufacturer: 'Becker Orthopedic',
        vendor: 'SPS',
        unit_of_issue: 'PR',
        type_of_brace: 'AFO',
        bin_location: 'Pavilion B Ortho · Bin B4',
        on_hand_quantity: 14,
        maximum_quantity: 20,
        reorder_limit: 6,
        unit_cost: 42.0,
        qr_code: 'OP-RWC-0001',
        barcode_value: '8829104421',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-10-29',
        last_restock_date: '2026-11-04',
        product_image: '',
        notes: 'Standard pediatric/adult medium flexure joints with molding dummies.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 6,
        site_id: 2,
        title: 'Copolymer Polypropylene Sheet 3/16" (Natural)',
        product_number: 'COPO-187-4896',
        manufacturer: 'Curbell Plastics',
        vendor: 'Direct',
        unit_of_issue: 'EA',
        type_of_brace: 'Fabrication Supplies',
        bin_location: 'RWC Fabrication Bay · Rack F1',
        on_hand_quantity: 9,
        maximum_quantity: 16,
        reorder_limit: 5,
        unit_cost: 68.0,
        qr_code: 'OP-RWC-0002',
        barcode_value: '3301982231',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-02',
        last_restock_date: '2026-11-11',
        product_image: '',
        notes: '48" x 96" sheet; primary thermoforming stock for custom AFO/TLSO.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 7,
        site_id: 2,
        title: 'Pediatric SMO Trimline Blank (Size 5–6)',
        product_number: 'SMO-PED-56',
        manufacturer: 'Surestep',
        vendor: 'Direct',
        unit_of_issue: 'PR',
        type_of_brace: 'Foot Orthotic',
        bin_location: 'Pavilion B Ortho · Bin A5',
        on_hand_quantity: 0,
        maximum_quantity: 8,
        reorder_limit: 2,
        unit_cost: 112.0,
        qr_code: 'OP-RWC-0003',
        barcode_value: '6612094410',
        alert_email: '',
        alert_email_sent: 1,
        reorder_date: '2026-12-13',
        last_restock_date: '2026-10-19',
        product_image: '',
        notes: 'Out of stock — urgent pediatric fitting next week.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 8,
        site_id: 2,
        title: 'Boston Brace TLSO Module (Symmetric M)',
        product_number: 'BB-TLSO-SYM-M',
        manufacturer: 'Boston O&P',
        vendor: 'Direct',
        unit_of_issue: 'EA',
        type_of_brace: 'Spinal / TLSO',
        bin_location: 'Pavilion D Spine · Shelf S2',
        on_hand_quantity: 4,
        maximum_quantity: 6,
        reorder_limit: 2,
        unit_cost: 245.0,
        qr_code: 'OP-RWC-0004',
        barcode_value: '9910443122',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-10-12',
        last_restock_date: '2026-10-22',
        product_image: '',
        notes: 'Pre-lined AliPlast spinal module.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 9,
        site_id: 3,
        title: 'Titanium 4-Hole Pyramid Adapter (Male)',
        product_number: 'TI-PYR-4H-M',
        manufacturer: 'Ottobock',
        vendor: 'Ottobock',
        unit_of_issue: 'EA',
        type_of_brace: 'Prosthetic Components',
        bin_location: 'Ste 900 Ortho Lab · Drawer P3',
        on_hand_quantity: 8,
        maximum_quantity: 16,
        reorder_limit: 4,
        unit_cost: 138.0,
        qr_code: 'OP-EMV-0001',
        barcode_value: '1188230091',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-05',
        last_restock_date: '2026-11-12',
        product_image: '',
        notes: 'ISO 10328 rated up to 125kg.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 10,
        site_id: 3,
        title: 'Plaster Bandage Roll 4" x 5 yd (Fast Set)',
        product_number: 'PLB-405-FS',
        manufacturer: 'BSN Medical',
        vendor: 'Pel Supply',
        unit_of_issue: 'BX',
        type_of_brace: 'Fabrication Supplies',
        bin_location: 'Ste 900 Casting Rm · Cab 1',
        on_hand_quantity: 3,
        maximum_quantity: 12,
        reorder_limit: 4,
        unit_cost: 36.5,
        qr_code: 'OP-EMV-0002',
        barcode_value: '1188230092',
        alert_email: '',
        alert_email_sent: 1,
        reorder_date: '2026-12-11',
        last_restock_date: '2026-11-09',
        product_image: '',
        notes: '12 rolls per box; fast-setting Gypsona for negative casts.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 11,
        site_id: 4,
        title: 'Carbon Fiber Braid 4" (12K Sleeve)',
        product_number: 'CF-BRD-400',
        manufacturer: 'Fillauer',
        vendor: 'Fillauer',
        unit_of_issue: 'RO',
        type_of_brace: 'Fabrication Supplies',
        bin_location: 'Ste 201 Ortho Supply · Shelf B2',
        on_hand_quantity: 12,
        maximum_quantity: 20,
        reorder_limit: 5,
        unit_cost: 165.0,
        qr_code: 'OP-LGT-0001',
        barcode_value: '5511002938',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-01',
        last_restock_date: '2026-11-14',
        product_image: '',
        notes: '12K braided carbon sleeve for composite layups.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 12,
        site_id: 4,
        title: 'Post-Op Hinged Knee Brace (Universal)',
        product_number: 'PO-HKB-UNI',
        manufacturer: 'DonJoy',
        vendor: 'DJO Global',
        unit_of_issue: 'EA',
        type_of_brace: 'Knee Orthotic',
        bin_location: 'Ste 201 Sports Med · Bin K1',
        on_hand_quantity: 4,
        maximum_quantity: 12,
        reorder_limit: 4,
        unit_cost: 128.0,
        qr_code: 'OP-LGT-0002',
        barcode_value: '5511002940',
        alert_email: '',
        alert_email_sent: 1,
        reorder_date: '2026-12-14',
        last_restock_date: '2026-11-18',
        product_image: '',
        notes: 'At par limit — telescoping ROM brace for ACL/TKA recovery.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 13,
        site_id: 5,
        title: 'KAFO Drop-Lock Knee Joint Pair (Stainless)',
        product_number: 'DLK-SS-19MM',
        manufacturer: 'Becker Orthopedic',
        vendor: 'Cascade Orthopedic',
        unit_of_issue: 'PR',
        type_of_brace: 'KAFO',
        bin_location: 'Ste 200 Ortho Room · Aisle 1A',
        on_hand_quantity: 7,
        maximum_quantity: 14,
        reorder_limit: 4,
        unit_cost: 154.0,
        qr_code: 'OP-PLV-0001',
        barcode_value: '5511002939',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-10-25',
        last_restock_date: '2026-11-03',
        product_image: '',
        notes: '3/4" upright drop-lock stainless steel joints.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 14,
        site_id: 5,
        title: 'Walker Boot CAM Tall (Large)',
        product_number: 'CAM-TALL-L',
        manufacturer: 'Ossur',
        vendor: 'Cascade Orthopedic',
        unit_of_issue: 'EA',
        type_of_brace: 'Foot & Ankle',
        bin_location: 'Ste 200 Fracture Care · Rack W3',
        on_hand_quantity: 11,
        maximum_quantity: 16,
        reorder_limit: 4,
        unit_cost: 64.0,
        qr_code: 'OP-PLV-0002',
        barcode_value: '7741008821',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-08',
        last_restock_date: '2026-11-19',
        product_image: '',
        notes: 'High-top controlled ankle motion boot for acute fracture care.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 15,
        site_id: 5,
        title: 'Prefab Wrist-Hand Cock-Up Splint (Right M)',
        product_number: 'WHO-CU-R-M',
        manufacturer: 'Ossur',
        vendor: 'SPS',
        unit_of_issue: 'EA',
        type_of_brace: 'Upper Extremity',
        bin_location: 'Ste 200 Upper Limb · Bin H2',
        on_hand_quantity: 6,
        maximum_quantity: 12,
        reorder_limit: 3,
        unit_cost: 38.0,
        qr_code: 'OP-PLV-0003',
        barcode_value: '7741008822',
        alert_email: '',
        alert_email_sent: 0,
        reorder_date: '2026-11-04',
        last_restock_date: '2026-11-16',
        product_image: '',
        notes: 'Breathable aluminum-stay volar wrist orthosis.',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
    ],
    orders: [
      {
        id: 1,
        order_number: 'PO-2026-0101',
        item_id: 2,
        site_id: 1,
        trigger_source: 'auto_par',
        status: 'pending',
        requested_quantity: 9,
        approved_quantity: null,
        received_quantity: null,
        quantity_at_request: 3,
        par_limit_at_request: 4,
        vendor: 'Cascade Orthopedic',
        unit_cost: 84.5,
        estimated_total: 760.5,
        requested_by_user_id: 3,
        requested_by_name: 'Jordan Taylor (CPO Tech) · QR Par Alert',
        reviewed_by_user_id: null,
        reviewed_by_name: null,
        reviewed_at: null,
        decision_notes: '',
        po_reference: '',
        ordered_at: null,
        received_at: null,
        created_at: '2026-12-10 14:45:00',
        updated_at: '2026-12-10 14:45:00',
      },
      {
        id: 2,
        order_number: 'PO-2026-0102',
        item_id: 3,
        site_id: 1,
        trigger_source: 'auto_par',
        status: 'pending',
        requested_quantity: 8,
        approved_quantity: null,
        received_quantity: null,
        quantity_at_request: 2,
        par_limit_at_request: 3,
        vendor: 'SPS',
        unit_cost: 195.0,
        estimated_total: 1560.0,
        requested_by_user_id: 3,
        requested_by_name: 'Jordan Taylor (CPO Tech) · QR Par Alert',
        reviewed_by_user_id: null,
        reviewed_by_name: null,
        reviewed_at: null,
        decision_notes: '',
        po_reference: '',
        ordered_at: null,
        received_at: null,
        created_at: '2026-12-12 11:20:00',
        updated_at: '2026-12-12 11:20:00',
      },
      {
        id: 3,
        order_number: 'PO-2026-0103',
        item_id: 7,
        site_id: 2,
        trigger_source: 'auto_par',
        status: 'pending',
        requested_quantity: 8,
        approved_quantity: null,
        received_quantity: null,
        quantity_at_request: 0,
        par_limit_at_request: 2,
        vendor: 'Direct',
        unit_cost: 112.0,
        estimated_total: 896.0,
        requested_by_user_id: 4,
        requested_by_name: 'Samira Patel (RWC Tech) · QR Par Alert',
        reviewed_by_user_id: null,
        reviewed_by_name: null,
        reviewed_at: null,
        decision_notes: '',
        po_reference: '',
        ordered_at: null,
        received_at: null,
        created_at: '2026-12-13 15:10:00',
        updated_at: '2026-12-13 15:10:00',
      },
      {
        id: 4,
        order_number: 'PO-2026-0104',
        item_id: 10,
        site_id: 3,
        trigger_source: 'auto_par',
        status: 'approved',
        requested_quantity: 9,
        approved_quantity: 9,
        received_quantity: null,
        quantity_at_request: 3,
        par_limit_at_request: 4,
        vendor: 'Pel Supply',
        unit_cost: 36.5,
        estimated_total: 328.5,
        requested_by_user_id: 5,
        requested_by_name: 'Devon Morales (East Bay Tech) · QR Par Alert',
        reviewed_by_user_id: 2,
        reviewed_by_name: 'Dr. Morgan Chen (Approver)',
        reviewed_at: '2026-12-13 16:40:00',
        decision_notes: 'Approved for standard monthly replenishment.',
        po_reference: '',
        ordered_at: null,
        received_at: null,
        created_at: '2026-12-13 12:15:00',
        updated_at: '2026-12-13 16:40:00',
      },
      {
        id: 5,
        order_number: 'PO-2026-0105',
        item_id: 12,
        site_id: 4,
        trigger_source: 'auto_par',
        status: 'pending',
        requested_quantity: 8,
        approved_quantity: null,
        received_quantity: null,
        quantity_at_request: 4,
        par_limit_at_request: 4,
        vendor: 'DJO Global',
        unit_cost: 128.0,
        estimated_total: 1024.0,
        requested_by_user_id: null,
        requested_by_name: 'Los Gatos Ortho Team · QR Par Alert',
        reviewed_by_user_id: null,
        reviewed_by_name: null,
        reviewed_at: null,
        decision_notes: '',
        po_reference: '',
        ordered_at: null,
        received_at: null,
        created_at: '2026-12-14 09:30:00',
        updated_at: '2026-12-14 09:30:00',
      },
      {
        id: 6,
        order_number: 'PO-2026-0100',
        item_id: 1,
        site_id: 1,
        trigger_source: 'manual',
        status: 'ordered',
        requested_quantity: 6,
        approved_quantity: 6,
        received_quantity: null,
        quantity_at_request: 4,
        par_limit_at_request: 4,
        vendor: 'Cascade Orthopedic',
        unit_cost: 84.5,
        estimated_total: 507.0,
        requested_by_user_id: 1,
        requested_by_name: 'Alex Rivera (Admin)',
        reviewed_by_user_id: 2,
        reviewed_by_name: 'Dr. Morgan Chen (Approver)',
        reviewed_at: '2026-12-09 14:20:00',
        decision_notes: 'Expedited shipping requested for 500P clinic.',
        po_reference: 'CO-88412',
        ordered_at: '2026-12-10 09:15:00',
        received_at: null,
        created_at: '2026-12-09 11:00:00',
        updated_at: '2026-12-10 09:15:00',
      },
    ],
    transactions: [
      {
        id: 5,
        item_id: 1,
        site_id: 1,
        actor_name: 'Alex Rivera (Admin)',
        action_type: 'restock',
        previous_quantity: 2,
        new_quantity: 6,
        delta: 4,
        notes: 'Received shipment from Cascade Orthopedic',
        created_at: '2026-12-08 10:05:00',
      },
      {
        id: 4,
        item_id: 12,
        site_id: 4,
        actor_name: 'Devon Morales (East Bay Tech)',
        action_type: 'qr_update',
        previous_quantity: 5,
        new_quantity: 4,
        delta: -1,
        notes: 'Issued in Los Gatos Sports Med clinic (reached par limit)',
        created_at: '2026-12-14 09:30:00',
      },
      {
        id: 3,
        item_id: 7,
        site_id: 2,
        actor_name: 'Samira Patel (RWC Tech)',
        action_type: 'qr_update',
        previous_quantity: 2,
        new_quantity: 0,
        delta: -2,
        notes: 'Final pairs pulled for Redwood City pediatric SMO delivery',
        created_at: '2026-12-13 15:10:00',
      },
      {
        id: 2,
        item_id: 3,
        site_id: 1,
        actor_name: 'Jordan Taylor (CPO Tech)',
        action_type: 'qr_update',
        previous_quantity: 4,
        new_quantity: 2,
        delta: -2,
        notes: 'Issued to transtibial prosthetic build #442',
        created_at: '2026-12-12 11:20:00',
      },
      {
        id: 1,
        item_id: 2,
        site_id: 1,
        actor_name: 'Jordan Taylor (CPO Tech)',
        action_type: 'qr_update',
        previous_quantity: 5,
        new_quantity: 3,
        delta: -2,
        notes: 'Dispensed for afternoon 500P clinic fittings (QR scan)',
        created_at: '2026-12-10 14:45:00',
      },
    ],
    alerts: [
      {
        id: 4,
        item_id: 12,
        order_id: 5,
        site_id: 4,
        recipient_email: 'losgatos-op-supply@stanfordhealthcare.org',
        subject: '[LOW STOCK ALERT] Post-Op Hinged Knee Brace (Universal) reached par limit (4 / 4 EA) — Los Gatos',
        body_text:
          'Item: Post-Op Hinged Knee Brace (Universal) (PO-HKB-UNI)\nSite: Stanford Health Care — Los Gatos\nOn-hand: 4 EA (Par limit: 4, Max: 12)\nSuggested Reorder Qty: 8 EA\nOrder #PO-2026-0105 is awaiting approval.',
        body_html:
          '<div style="font-family:sans-serif;max-width:560px"><h2>Low Stock Par Alert</h2><p><strong>Post-Op Hinged Knee Brace (Universal)</strong> (<code>PO-HKB-UNI</code>) at <strong>Stanford Health Care — Los Gatos</strong> has reached <strong>4 EA</strong> (par limit: 4).</p><p>Order <strong>PO-2026-0105</strong> (8 EA from DJO Global) has been queued for approval.</p></div>',
        delivery_status: 'logged_preview',
        error_message: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
        sent_at: '2026-12-14 09:30:00',
      },
      {
        id: 3,
        item_id: 7,
        order_id: 3,
        site_id: 2,
        recipient_email: 'redwoodcity-op-supply@stanfordhealthcare.org',
        subject: '[OUT OF STOCK ALERT] Pediatric SMO Trimline Blank (Size 5–6) is at 0 PR — Redwood City',
        body_text:
          'Item: Pediatric SMO Trimline Blank (Size 5–6) (SMO-PED-56)\nSite: Stanford Medicine Outpatient Center — Redwood City\nOn-hand: 0 PR (Par limit: 2, Max: 8)\nSuggested Reorder Qty: 8 PR\nOrder #PO-2026-0103 is awaiting approval.',
        body_html:
          '<div style="font-family:sans-serif;max-width:560px"><h2>Out of Stock Alert</h2><p><strong>Pediatric SMO Trimline Blank (Size 5–6)</strong> (<code>SMO-PED-56</code>) at <strong>Stanford Medicine Outpatient Center — Redwood City</strong> is at <strong>0 PR</strong>.</p><p>Order <strong>PO-2026-0103</strong> (8 PR from Direct) has been queued for approval.</p></div>',
        delivery_status: 'logged_preview',
        error_message: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
        sent_at: '2026-12-13 15:10:00',
      },
      {
        id: 2,
        item_id: 3,
        order_id: 2,
        site_id: 1,
        recipient_email: 'prosthetics-lead@stanfordhealthcare.org',
        subject: '[LOW STOCK ALERT] Alpha Classic Gel Liner 6mm (Medium) reached par limit (2 / 3 EA) — Palo Alto',
        body_text:
          'Item: Alpha Classic Gel Liner 6mm (Medium) (ALP-6M-STD)\nSite: Stanford Hospital — Palo Alto\nOn-hand: 2 EA (Par limit: 3, Max: 10)\nSuggested Reorder Qty: 8 EA\nOrder #PO-2026-0102 is awaiting approval.',
        body_html:
          '<div style="font-family:sans-serif;max-width:560px"><h2>Low Stock Par Alert</h2><p><strong>Alpha Classic Gel Liner 6mm (Medium)</strong> (<code>ALP-6M-STD</code>) at <strong>Stanford Hospital — Palo Alto</strong> has dropped to <strong>2 EA</strong> (par limit: 3).</p><p>Order <strong>PO-2026-0102</strong> (8 EA from SPS) has been queued for approval.</p></div>',
        delivery_status: 'logged_preview',
        error_message: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
        sent_at: '2026-12-12 11:20:00',
      },
      {
        id: 1,
        item_id: 2,
        order_id: 1,
        site_id: 1,
        recipient_email: 'paloalto-op-supply@stanfordhealthcare.org',
        subject: '[LOW STOCK ALERT] Freeflow AFO LT (Medium) reached par limit (3 / 4 EA) — Palo Alto',
        body_text:
          'Item: Freeflow AFO LT (Medium) (FF-AFO-L-M)\nSite: Stanford Hospital — Palo Alto\nOn-hand: 3 EA (Par limit: 4, Max: 12)\nSuggested Reorder Qty: 9 EA\nOrder #PO-2026-0101 is awaiting approval.',
        body_html:
          '<div style="font-family:sans-serif;max-width:560px"><h2>Low Stock Par Alert</h2><p><strong>Freeflow AFO LT (Medium)</strong> (<code>FF-AFO-L-M</code>) at <strong>Stanford Hospital — Palo Alto</strong> has dropped to <strong>3 EA</strong> (par limit: 4).</p><p>Order <strong>PO-2026-0101</strong> (9 EA from Cascade Orthopedic) has been queued for approval.</p></div>',
        delivery_status: 'logged_preview',
        error_message: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
        sent_at: '2026-12-10 14:45:00',
      },
    ],
    settings: {
      organization_name: 'Stanford Health Care · O&P Logistics',
      public_base_url: getDefaultPublicBaseUrl(),
      default_alert_email: 'op-purchasing@stanfordhealthcare.org',
      smtp_host: '',
      smtp_port: '587',
      smtp_secure: 'false',
      smtp_user: '',
      smtp_pass_configured: false,
      smtp_from: 'Stanford Health Care O&P Alerts <op-inventory@stanfordhealthcare.org>',
      alert_grace_minutes: '10',
      alert_cooldown_hours: '24',
      suppress_alerts_with_open_order: 'true',
    },
    pendingAlerts: [],
    nextSiteId: 6,
    nextUserId: 6,
    nextItemId: 16,
    nextOrderId: 7,
    nextOrderSeq: 106,
    nextTxId: 6,
    nextAlertId: 5,
  };
}

function loadState(): MockState {
  let st: MockState | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) st = JSON.parse(raw) as MockState;
  } catch {
    // ignore storage errors
  }
  if (!st) {
    st = createInitialState();
  }
  let dirty = false;
  if (!st.seededImagesMigrated) {
    for (const it of st.items) {
      if (!it.product_image && SEEDED_DEVICE_IMAGES[it.qr_code]) {
        it.product_image = SEEDED_DEVICE_IMAGES[it.qr_code];
      }
    }
    st.seededImagesMigrated = true;
    dirty = true;
  }
  if (!Array.isArray(st.pendingAlerts)) {
    st.pendingAlerts = [];
    dirty = true;
  }
  if (st.settings.alert_grace_minutes === undefined) {
    st.settings.alert_grace_minutes = '10';
    dirty = true;
  }
  if (st.settings.alert_cooldown_hours === undefined) {
    st.settings.alert_cooldown_hours = '24';
    dirty = true;
  }
  if (st.settings.suppress_alerts_with_open_order === undefined) {
    st.settings.suppress_alerts_with_open_order = 'true';
    dirty = true;
  }
  if (dirty) saveState(st);
  return st;
}

function saveState(st: MockState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {
    // ignore storage errors
  }
}

function getCurrentUser(st: MockState): AuthUser | null {
  try {
    const idRaw = localStorage.getItem(SESSION_KEY);
    if (!idRaw) return null;
    const u = st.users.find((x) => x.id === Number(idRaw) && x.is_active === 1);
    if (!u) return null;
    return toAuthUser(u);
  } catch {
    return null;
  }
}

function setCurrentUser(id: number | null): void {
  try {
    if (id === null) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, String(id));
  } catch {
    // ignore
  }
}

function toAuthUser(u: MockUserRecord): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    site_id: u.site_id,
    has_pin: Boolean(u.has_pin),
  };
}

function httpError(message: string, status: number): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function computeStatus(onHand: number, par: number): QuantityStatus {
  if (onHand <= 0) return 'out_of_stock';
  if (onHand <= par) return 'low_stock';
  return 'in_stock';
}

function enrichItem(st: MockState, raw: MockItemRecord): InventoryItem {
  const site = st.sites.find((s) => s.id === raw.site_id) || st.sites[0];
  const openOrder = [...st.orders]
    .reverse()
    .find((o) => o.item_id === raw.id && ['pending', 'approved', 'ordered'].includes(o.status));
  const pending = (st.pendingAlerts || []).find((p) => p.item_id === raw.id);
  const alertEmail = raw.alert_email.trim();
  const siteEmail = site.default_alert_email.trim();
  const globalEmail = st.settings.default_alert_email.trim();

  return {
    ...raw,
    last_alert_sent_at: raw.last_alert_sent_at ?? null,
    pending_alert_send_at: pending ? pending.scheduled_send_at : null,
    site_code: site.code,
    site_name: site.name,
    site_default_alert_email: siteEmail,
    effective_alert_email: alertEmail || siteEmail || globalEmail,
    quantity_status: computeStatus(raw.on_hand_quantity, raw.reorder_limit),
    suggested_reorder_qty: Math.max(1, raw.maximum_quantity - raw.on_hand_quantity),
    open_order_id: openOrder ? openOrder.id : null,
    open_order_status: openOrder ? openOrder.status : null,
  };
}

function enrichOrder(st: MockState, raw: MockOrderRecord): OrderRecord {
  const item = st.items.find((i) => i.id === raw.item_id);
  const site = st.sites.find((s) => s.id === raw.site_id);
  return {
    ...raw,
    item_title: item?.title ?? 'Line Item',
    item_product_number: item?.product_number ?? '',
    item_unit_of_issue: item?.unit_of_issue ?? 'EA',
    item_bin_location: item?.bin_location ?? '',
    item_current_on_hand: item?.on_hand_quantity ?? 0,
    item_current_par: item?.reorder_limit ?? 0,
    item_current_max: item?.maximum_quantity ?? 0,
    item_qr_code: item?.qr_code ?? '',
    site_code: site?.code ?? '',
    site_name: site?.name ?? '',
  };
}

function enrichTx(st: MockState, raw: StockTransaction): StockTransaction {
  const item = st.items.find((i) => i.id === raw.item_id);
  const site = st.sites.find((s) => s.id === raw.site_id);
  return {
    ...raw,
    item_title: item?.title ?? 'Line Item',
    item_product_number: item?.product_number ?? '',
    item_unit_of_issue: item?.unit_of_issue ?? 'EA',
    site_code: site?.code ?? '',
    site_name: site?.name ?? '',
  };
}

function enrichAlert(st: MockState, raw: EmailAlertRecord): EmailAlertRecord {
  const item = raw.item_id ? st.items.find((i) => i.id === raw.item_id) : undefined;
  const order = raw.order_id ? st.orders.find((o) => o.id === raw.order_id) : undefined;
  const site = raw.site_id ? st.sites.find((s) => s.id === raw.site_id) : undefined;
  return {
    ...raw,
    item_title: item?.title,
    item_product_number: item?.product_number,
    order_number: order?.order_number,
    site_code: site?.code,
    site_name: site?.name,
  };
}

function generateQrCode(st: MockState, siteCode: string): string {
  const cleanCode = siteCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6) || 'SHC';
  let maxNum = 0;
  const prefix = `OP-${cleanCode}-`;
  for (const it of st.items) {
    if (it.qr_code.startsWith(prefix)) {
      const n = Number(it.qr_code.slice(prefix.length));
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, '0')}`;
}

function nextOrderNumber(st: MockState): string {
  const year = new Date().getFullYear();
  return `PO-${year}-${String(st.nextOrderSeq++).padStart(4, '0')}`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getMockAlertPolicy(st: MockState) {
  const g = Number(st.settings.alert_grace_minutes ?? '10');
  const c = Number(st.settings.alert_cooldown_hours ?? '24');
  const s = st.settings.suppress_alerts_with_open_order ?? 'true';
  return {
    graceMinutes: Number.isFinite(g) ? Math.min(120, Math.max(0, Math.round(g))) : 10,
    cooldownHours: Number.isFinite(c) ? Math.min(168, Math.max(0, Math.round(c))) : 24,
    suppressWithOpenOrder: s !== 'false',
  };
}

function getMockCooldownUntilIso(lastAlertSentAt: string | null | undefined, cooldownHours: number): string | null {
  if (!lastAlertSentAt || cooldownHours <= 0) return null;
  const normalized = lastAlertSentAt.includes('T')
    ? lastAlertSentAt
    : `${lastAlertSentAt.replace(' ', 'T')}Z`;
  const sentMs = Date.parse(normalized);
  if (Number.isNaN(sentMs)) return null;
  const untilMs = sentMs + cooldownHours * 60 * 60 * 1000;
  return untilMs > Date.now() ? new Date(untilMs).toISOString() : null;
}

function cancelMockPendingAlert(st: MockState, itemId: number): boolean {
  if (!st.pendingAlerts) st.pendingAlerts = [];
  const before = st.pendingAlerts.length;
  st.pendingAlerts = st.pendingAlerts.filter((p) => p.item_id !== itemId);
  return st.pendingAlerts.length < before;
}

function finalizeMockParAlert(
  st: MockState,
  itemId: number,
  actor: { id: number | null; name: string }
) {
  cancelMockPendingAlert(st, itemId);
  const raw = st.items.find((i) => i.id === itemId && i.is_active === 1);
  if (!raw) {
    return {
      item: null as InventoryItem | null,
      autoOrderCreated: null as { id: number; order_number: string; requested_quantity: number } | null,
      emailAlert: null as {
        alertId: number;
        recipientEmail: string;
        subject: string;
        deliveryStatus: 'sent' | 'logged_preview' | 'failed';
        errorMessage: string;
      } | null,
      suppressionReason: null as 'open_order' | 'cooldown' | 'already_sent' | 'above_par' | null,
      cooldownUntil: null as string | null,
    };
  }

  if (raw.on_hand_quantity > raw.reorder_limit) {
    saveState(st);
    return {
      item: enrichItem(st, raw),
      autoOrderCreated: null,
      emailAlert: null,
      suppressionReason: 'above_par' as const,
      cooldownUntil: null,
    };
  }

  const site = st.sites.find((s) => s.id === raw.site_id) || st.sites[0];
  const policy = getMockAlertPolicy(st);
  const ts = nowSql();
  const suggestedQty = Math.max(1, raw.maximum_quantity - raw.on_hand_quantity);
  const openOrder = st.orders.find(
    (o) => o.item_id === raw.id && ['pending', 'approved', 'ordered'].includes(o.status)
  );
  let orderIdForAlert: number | null = openOrder?.id ?? null;
  let orderNumForAlert: string | null = openOrder?.order_number ?? null;
  let autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null = null;
  let emailAlert: {
    alertId: number;
    recipientEmail: string;
    subject: string;
    deliveryStatus: 'sent' | 'logged_preview' | 'failed';
    errorMessage: string;
  } | null = null;
  let suppressionReason: 'open_order' | 'cooldown' | 'already_sent' | null = null;
  const cooldownUntil = getMockCooldownUntilIso(raw.last_alert_sent_at, policy.cooldownHours);

  if (openOrder && policy.suppressWithOpenOrder) {
    suppressionReason = 'open_order';
  } else {
    if (!openOrder) {
      const orderNumber = nextOrderNumber(st);
      const estTotal = Number((suggestedQty * raw.unit_cost).toFixed(2));
      const newOrder: MockOrderRecord = {
        id: st.nextOrderId++,
        order_number: orderNumber,
        item_id: raw.id,
        site_id: raw.site_id,
        trigger_source: 'auto_par',
        status: 'pending',
        requested_quantity: suggestedQty,
        approved_quantity: null,
        received_quantity: null,
        quantity_at_request: raw.on_hand_quantity,
        par_limit_at_request: raw.reorder_limit,
        vendor: raw.vendor,
        unit_cost: raw.unit_cost,
        estimated_total: estTotal,
        requested_by_user_id: actor.id,
        requested_by_name: `${actor.name} · Par Alert`,
        reviewed_by_user_id: null,
        reviewed_by_name: null,
        reviewed_at: null,
        decision_notes: '',
        po_reference: '',
        ordered_at: null,
        received_at: null,
        created_at: ts,
        updated_at: ts,
      };
      st.orders.unshift(newOrder);
      orderIdForAlert = newOrder.id;
      orderNumForAlert = orderNumber;
      autoOrderCreated = { id: newOrder.id, order_number: orderNumber, requested_quantity: suggestedQty };
    }

    if (cooldownUntil) {
      suppressionReason = 'cooldown';
    } else if (raw.alert_email_sent === 1) {
      suppressionReason = 'already_sent';
    } else {
      const recipientEmail = raw.alert_email.trim() || site.default_alert_email || st.settings.default_alert_email;
      const isOut = raw.on_hand_quantity <= 0;
      const sev = isOut ? 'OUT OF STOCK ALERT' : 'LOW STOCK ALERT';
      const subject = `[${sev}] ${raw.title} (${raw.on_hand_quantity} / ${raw.reorder_limit} ${raw.unit_of_issue}) — ${site.name}`;
      const bodyText = `${raw.title} (${raw.product_number}) at ${site.name} reached ${raw.on_hand_quantity} ${raw.unit_of_issue} (Par: ${raw.reorder_limit}). Suggested reorder: ${suggestedQty} ${raw.unit_of_issue}. Order: ${orderNumForAlert}`;
      const bodyHtml = `<div style="font-family:sans-serif;max-width:560px"><h2>${escapeHtml(sev)}</h2><p><strong>${escapeHtml(raw.title)}</strong> (<code>${escapeHtml(raw.product_number)}</code>) at <strong>${escapeHtml(site.name)}</strong> (${escapeHtml(raw.bin_location)}) reached <strong>${raw.on_hand_quantity} ${escapeHtml(raw.unit_of_issue)}</strong> (Par limit: ${raw.reorder_limit}).</p><p>Order <strong>${escapeHtml(orderNumForAlert || '')}</strong> (${suggestedQty} ${escapeHtml(raw.unit_of_issue)} from ${escapeHtml(raw.vendor)}) is awaiting approval.</p></div>`;
      const alertId = st.nextAlertId++;
      st.alerts.unshift({
        id: alertId,
        item_id: raw.id,
        order_id: orderIdForAlert,
        site_id: raw.site_id,
        recipient_email: recipientEmail,
        subject,
        body_text: bodyText,
        body_html: bodyHtml,
        delivery_status: 'logged_preview',
        error_message: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
        sent_at: ts,
      });
      raw.alert_email_sent = 1;
      raw.last_alert_sent_at = new Date().toISOString();
      emailAlert = {
        alertId,
        recipientEmail,
        subject,
        deliveryStatus: 'logged_preview',
        errorMessage: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
      };
    }
  }

  saveState(st);
  return {
    item: enrichItem(st, raw),
    autoOrderCreated,
    emailAlert,
    suppressionReason,
    cooldownUntil,
  };
}

function processDueMockPendingAlerts(st: MockState): void {
  if (!st.pendingAlerts || st.pendingAlerts.length === 0) return;
  const nowMs = Date.now();
  const due = st.pendingAlerts.filter((p) => {
    const t = Date.parse(p.scheduled_send_at);
    return !Number.isNaN(t) && t <= nowMs;
  });
  for (const p of due) {
    finalizeMockParAlert(st, p.item_id, { id: p.triggered_by_user_id, name: p.triggered_by_name });
  }
}

function listMockPendingAlerts(st: MockState): PendingParAlertRecord[] {
  const globalEmail = st.settings.default_alert_email.trim();
  const out: PendingParAlertRecord[] = [];
  for (const p of st.pendingAlerts || []) {
    const raw = st.items.find((i) => i.id === p.item_id && i.is_active === 1);
    if (!raw) continue;
    const site = st.sites.find((s) => s.id === raw.site_id) || st.sites[0];
    out.push({
      item_id: p.item_id,
      scheduled_send_at: p.scheduled_send_at,
      triggered_by_user_id: p.triggered_by_user_id,
      triggered_by_name: p.triggered_by_name,
      created_at: p.created_at,
      updated_at: p.updated_at,
      item_title: raw.title,
      item_product_number: raw.product_number,
      qr_code: raw.qr_code,
      site_id: raw.site_id,
      site_code: site.code,
      site_name: site.name,
      on_hand_quantity: raw.on_hand_quantity,
      reorder_limit: raw.reorder_limit,
      maximum_quantity: raw.maximum_quantity,
      unit_of_issue: raw.unit_of_issue,
      effective_alert_email: raw.alert_email.trim() || site.default_alert_email.trim() || globalEmail,
    });
  }
  return out.sort((a, b) => a.scheduled_send_at.localeCompare(b.scheduled_send_at));
}

function performQuantityUpdate(
  st: MockState,
  itemId: number,
  newQuantity: number,
  actionType: 'qr_update' | 'manual_adjust' | 'restock',
  actor: { id: number | null; name: string },
  notes = ''
) {
  const raw = st.items.find((i) => i.id === itemId && i.is_active === 1);
  if (!raw) throw httpError('Inventory item not found.', 404);

  const site = st.sites.find((s) => s.id === raw.site_id) || st.sites[0];
  const previousQuantity = raw.on_hand_quantity;
  const clamped = Math.max(0, Math.round(Number(newQuantity) || 0));
  const delta = clamped - previousQuantity;
  const ts = nowSql();

  raw.on_hand_quantity = clamped;
  raw.updated_at = ts;
  // Only update last_restock_date on actual restock/order receive — not upward QR typo fixes
  if (actionType === 'restock') {
    raw.last_restock_date = todayIso();
  }

  st.transactions.unshift({
    id: st.nextTxId++,
    item_id: raw.id,
    site_id: raw.site_id,
    actor_name: actor.name,
    action_type: actionType,
    previous_quantity: previousQuantity,
    new_quantity: clamped,
    delta,
    notes,
    created_at: ts,
  });

  let parTriggered = false;
  let autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null = null;
  let emailAlert: {
    alertId: number;
    recipientEmail: string;
    subject: string;
    deliveryStatus: 'sent' | 'logged_preview' | 'failed';
    errorMessage: string;
  } | null = null;
  let pendingAlert: { scheduledSendAt: string; graceMinutes: number; recipientEmail: string } | null = null;
  let alertCancelled = false;
  let suppressionReason: 'open_order' | 'cooldown' | 'already_sent' | null = null;
  let cooldownUntil: string | null = null;

  if (clamped > raw.reorder_limit) {
    alertCancelled = cancelMockPendingAlert(st, raw.id);
    if (actionType === 'restock') {
      raw.alert_email_sent = 0;
      raw.last_alert_sent_at = null;
    } else if (raw.alert_email_sent === 1) {
      raw.alert_email_sent = 0;
    }
  } else {
    parTriggered = true;
    const policy = getMockAlertPolicy(st);
    const openOrder = st.orders.find(
      (o) => o.item_id === raw.id && ['pending', 'approved', 'ordered'].includes(o.status)
    );
    cooldownUntil = getMockCooldownUntilIso(raw.last_alert_sent_at, policy.cooldownHours);

    if (openOrder && policy.suppressWithOpenOrder) {
      cancelMockPendingAlert(st, raw.id);
      suppressionReason = 'open_order';
    } else if (cooldownUntil) {
      cancelMockPendingAlert(st, raw.id);
      suppressionReason = 'cooldown';
    } else if (raw.alert_email_sent === 1) {
      cancelMockPendingAlert(st, raw.id);
      suppressionReason = 'already_sent';
    } else if (policy.graceMinutes > 0) {
      if (!st.pendingAlerts) st.pendingAlerts = [];
      const existingPending = st.pendingAlerts.find((p) => p.item_id === raw.id);
      const scheduledSendAt =
        existingPending?.scheduled_send_at ??
        new Date(Date.now() + policy.graceMinutes * 60 * 1000).toISOString();
      if (existingPending) {
        existingPending.triggered_by_user_id = actor.id;
        existingPending.triggered_by_name = actor.name;
        existingPending.updated_at = ts;
      } else {
        st.pendingAlerts.push({
          item_id: raw.id,
          scheduled_send_at: scheduledSendAt,
          triggered_by_user_id: actor.id,
          triggered_by_name: actor.name,
          created_at: ts,
          updated_at: ts,
        });
      }
      pendingAlert = {
        scheduledSendAt,
        graceMinutes: policy.graceMinutes,
        recipientEmail: raw.alert_email.trim() || site.default_alert_email || st.settings.default_alert_email,
      };
    } else {
      const finalized = finalizeMockParAlert(st, raw.id, actor);
      autoOrderCreated = finalized.autoOrderCreated;
      emailAlert = finalized.emailAlert;
      suppressionReason =
        finalized.suppressionReason === 'above_par' ? null : finalized.suppressionReason;
      cooldownUntil = finalized.cooldownUntil;
    }
  }

  saveState(st);
  return {
    item: enrichItem(st, raw),
    previousQuantity,
    newQuantity: clamped,
    delta,
    parTriggered,
    autoOrderCreated,
    emailAlert,
    pendingAlert,
    alertCancelled,
    suppressionReason,
    cooldownUntil,
  };
}

function parseJsonBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (!body || typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function handleMockApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const [pathname, queryStr = ''] = path.split('?');
  const params = new URLSearchParams(queryStr);
  const body = parseJsonBody(options.body);
  const st = loadState();
  processDueMockPendingAlerts(st);
  const user = getCurrentUser(st);

  // ---------- AUTH ----------
  if (pathname === '/api/auth/me' && method === 'GET') {
    return { user } as T;
  }
  if (pathname === '/api/auth/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const match = st.users.find((u) => u.is_active === 1 && u.email.toLowerCase() === email && u.password === password);
    if (!match) throw httpError('Invalid email or password.', 401);
    setCurrentUser(match.id);
    return { user: toAuthUser(match) } as T;
  }
  if (pathname === '/api/auth/pin-login' && method === 'POST') {
    const pin = String(body.pin || '').trim();
    const match = st.users.find((u) => u.is_active === 1 && u.has_pin === 1 && u.pin === pin);
    if (!match) throw httpError('Unrecognized staff PIN.', 401);
    setCurrentUser(match.id);
    return { user: toAuthUser(match) } as T;
  }
  if (pathname === '/api/auth/logout' && method === 'POST') {
    setCurrentUser(null);
    return { ok: true } as T;
  }

  // ---------- ITEMS META ----------
  if (pathname === '/api/items/meta' && method === 'GET') {
    const activeItems = st.items.filter((i) => i.is_active === 1);
    const braceTypes = Array.from(new Set(activeItems.map((i) => i.type_of_brace))).sort();
    const vendors = Array.from(new Set(activeItems.map((i) => i.vendor))).sort();
    return {
      sites: st.sites.filter((s) => s.is_active === 1),
      braceTypes,
      vendors,
      unitsOfIssue: ['EA', 'PR', 'BX', 'PK', 'RO', 'CS', 'FT', 'LB'],
    } as T;
  }

  // ---------- ITEMS LIST / CREATE ----------
  if (pathname === '/api/items' && method === 'GET') {
    const siteId = params.get('siteId') ? Number(params.get('siteId')) : undefined;
    const search = (params.get('search') || '').trim().toLowerCase();
    const braceType = params.get('braceType') || 'all';
    const vendor = params.get('vendor') || 'all';
    const status = params.get('status') || 'all';

    let items = st.items
      .filter((i) => i.is_active === 1)
      .filter((i) => !siteId || i.site_id === siteId)
      .filter((i) => braceType === 'all' || i.type_of_brace === braceType)
      .filter((i) => vendor === 'all' || i.vendor === vendor)
      .filter((i) => {
        if (!search) return true;
        return [
          i.title,
          i.product_number,
          i.manufacturer,
          i.vendor,
          i.bin_location,
          i.qr_code,
          i.barcode_value,
        ].some((field) => field.toLowerCase().includes(search));
      })
      .map((i) => enrichItem(st, i))
      .sort((a, b) => a.title.localeCompare(b.title));

    if (status !== 'all') {
      items =
        status === 'needs_reorder'
          ? items.filter((it) => it.quantity_status !== 'in_stock')
          : items.filter((it) => it.quantity_status === status);
    }

    return { items, publicBaseUrl: st.settings.public_base_url || getDefaultPublicBaseUrl() } as T;
  }

  if (pathname === '/api/items' && method === 'POST') {
    if (!user || (user.role !== 'admin' && user.role !== 'approver')) {
      throw httpError('Admin or Approver role required to add items.', 403);
    }
    const siteId = Number(body.site_id);
    const site = st.sites.find((s) => s.id === siteId);
    if (!site) throw httpError('Selected site does not exist.', 400);
    const qrCode = String(body.qr_code || '').trim() || generateQrCode(st, site.code);
    if (st.items.some((i) => i.qr_code.toLowerCase() === qrCode.toLowerCase())) {
      throw httpError(`QR code "${qrCode}" is already assigned to another item.`, 409);
    }
    const ts = nowSql();
    const onHand = Math.max(0, Number(body.on_hand_quantity) || 0);
    const created: MockItemRecord = {
      id: st.nextItemId++,
      site_id: siteId,
      title: String(body.title || '').trim(),
      product_number: String(body.product_number || '').trim(),
      manufacturer: String(body.manufacturer || '').trim(),
      vendor: String(body.vendor || 'Direct').trim(),
      unit_of_issue: String(body.unit_of_issue || 'EA').trim().toUpperCase(),
      type_of_brace: String(body.type_of_brace || 'General O&P').trim(),
      bin_location: String(body.bin_location || 'O&P Lab').trim(),
      on_hand_quantity: onHand,
      maximum_quantity: Math.max(1, Number(body.maximum_quantity) || 10),
      reorder_limit: Math.max(0, Number(body.reorder_limit) || 3),
      unit_cost: Math.max(0, Number(body.unit_cost) || 0),
      qr_code: qrCode,
      barcode_value: String(body.barcode_value || '').trim(),
      alert_email: String(body.alert_email || '').trim(),
      alert_email_sent: 0,
      reorder_date: null,
      last_restock_date: todayIso(),
      product_image: String(body.product_image || '').trim(),
      notes: String(body.notes || '').trim(),
      is_active: 1,
      created_at: ts,
      updated_at: ts,
    };
    st.items.push(created);
    st.transactions.unshift({
      id: st.nextTxId++,
      item_id: created.id,
      site_id: siteId,
      actor_name: user.name,
      action_type: 'initial',
      previous_quantity: 0,
      new_quantity: onHand,
      delta: onHand,
      notes: 'Initial line item created',
      created_at: ts,
    });
    saveState(st);
    const base = (st.settings.public_base_url || getDefaultPublicBaseUrl()).replace(/\/+$/, '');
    return { item: enrichItem(st, created), scanUrl: `${base}/#/scan/${encodeURIComponent(qrCode)}` } as T;
  }

  // ---------- ITEMS IMPORT CSV ----------
  if (pathname === '/api/items/import-csv' && method === 'POST') {
    if (!user || (user.role !== 'admin' && user.role !== 'approver')) {
      throw httpError('Admin or Approver role required to import CSV.', 403);
    }
    const siteId = Number(body.site_id);
    const site = st.sites.find((s) => s.id === siteId);
    if (!site) throw httpError('Site not found.', 400);
    const rows = Array.isArray(body.rows) ? (body.rows as Record<string, unknown>[]) : [];
    const ts = nowSql();
    let count = 0;
    for (const r of rows) {
      const title = String(r.title || '').trim();
      if (!title) continue;
      const qr = generateQrCode(st, site.code);
      const onHand = Math.max(0, Number(r.on_hand_quantity) || 0);
      const newItem: MockItemRecord = {
        id: st.nextItemId++,
        site_id: siteId,
        title,
        product_number: String(r.product_number || qr).trim(),
        manufacturer: String(r.manufacturer || '').trim(),
        vendor: String(r.vendor || 'Direct').trim(),
        unit_of_issue: String(r.unit_of_issue || 'EA').trim().toUpperCase(),
        type_of_brace: String(r.type_of_brace || 'General O&P').trim(),
        bin_location: String(r.bin_location || 'O&P Lab').trim(),
        on_hand_quantity: onHand,
        maximum_quantity: Math.max(1, Number(r.maximum_quantity) || 10),
        reorder_limit: Math.max(0, Number(r.reorder_limit) || 3),
        unit_cost: Math.max(0, Number(r.unit_cost) || 0),
        qr_code: qr,
        barcode_value: String(r.barcode_value || '').trim(),
        alert_email: String(r.alert_email || '').trim(),
        alert_email_sent: 0,
        reorder_date: null,
        last_restock_date: todayIso(),
        product_image: '',
        notes: 'Imported from CSV',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      };
      st.items.push(newItem);
      st.transactions.unshift({
        id: st.nextTxId++,
        item_id: newItem.id,
        site_id: siteId,
        actor_name: user.name,
        action_type: 'import',
        previous_quantity: 0,
        new_quantity: onHand,
        delta: onHand,
        notes: 'Imported from CSV',
        created_at: ts,
      });
      count++;
    }
    saveState(st);
    return { imported: count } as T;
  }

  // ---------- ITEMS BY-CODE LOOKUP / QUANTITY ----------
  const byCodeQtyMatch = pathname.match(/^\/api\/items\/by-code\/([^/]+)\/quantity$/);
  if (byCodeQtyMatch && method === 'POST') {
    const code = decodeURIComponent(byCodeQtyMatch[1]).trim().toLowerCase();
    const raw = st.items.find(
      (i) => i.is_active === 1 && (i.qr_code.toLowerCase() === code || i.barcode_value.toLowerCase() === code)
    );
    if (!raw) throw httpError(`Line item not found for code "${decodeURIComponent(byCodeQtyMatch[1])}".`, 404);
    let actor: { id: number | null; name: string } | null = user;
    const suppliedPin = String(body.pin || '').trim();
    if (!actor && suppliedPin) {
      const pinMatch = st.users.find((u) => u.is_active === 1 && u.has_pin === 1 && u.pin === suppliedPin);
      if (!pinMatch) throw httpError('Invalid 4-digit staff PIN.', 401);
      actor = toAuthUser(pinMatch);
    }
    if (!actor) {
      actor = { id: null, name: 'QR Floor Scan' };
    }
    return performQuantityUpdate(st, raw.id, Number(body.new_quantity), 'qr_update', actor, String(body.notes || '')) as T;
  }

  const byCodeMatch = pathname.match(/^\/api\/items\/by-code\/([^/]+)$/);
  if (byCodeMatch && method === 'GET') {
    const decoded = decodeURIComponent(byCodeMatch[1]).trim();
    const lower = decoded.toLowerCase();
    const raw = st.items.find(
      (i) => i.is_active === 1 && (i.qr_code.toLowerCase() === lower || i.barcode_value.toLowerCase() === lower)
    );
    if (!raw) throw httpError(`No inventory line item found for code "${decoded}".`, 404);
    const recentTransactions = st.transactions
      .filter((t) => t.item_id === raw.id)
      .slice(0, 10)
      .map((t) => enrichTx(st, t));
    const base = (st.settings.public_base_url || getDefaultPublicBaseUrl()).replace(/\/+$/, '');
    return {
      item: enrichItem(st, raw),
      scanUrl: `${base}/#/scan/${encodeURIComponent(raw.qr_code)}`,
      recentTransactions,
    } as T;
  }

  // ---------- ITEM BY ID ----------
  const itemQtyMatch = pathname.match(/^\/api\/items\/(\d+)\/quantity$/);
  if (itemQtyMatch && method === 'POST') {
    const id = Number(itemQtyMatch[1]);
    let actor = user;
    if (!actor && body.pin) {
      const pinMatch = st.users.find((u) => u.is_active === 1 && u.has_pin === 1 && u.pin === String(body.pin).trim());
      if (!pinMatch) throw httpError('Invalid 4-digit staff PIN.', 401);
      actor = toAuthUser(pinMatch);
    }
    if (!actor) throw httpError('Please sign in or enter your 4-digit staff PIN.', 401);
    const actionType =
      body.action_type === 'manual_adjust' || body.action_type === 'restock' ? body.action_type : 'qr_update';
    return performQuantityUpdate(st, id, Number(body.new_quantity), actionType, actor, String(body.notes || '')) as T;
  }

  const itemImageMatch = pathname.match(/^\/api\/items\/(\d+)\/image$/);
  if (itemImageMatch && (method === 'POST' || method === 'DELETE')) {
    const id = Number(itemImageMatch[1]);
    if (!user) throw httpError('Authentication required.', 401);
    if (user.role !== 'admin' && user.role !== 'approver') {
      throw httpError('Admin or Approver role required to modify device images.', 403);
    }
    const raw = st.items.find((i) => i.id === id && i.is_active === 1);
    if (!raw) throw httpError('Inventory item not found.', 404);

    if (method === 'DELETE') {
      raw.product_image = '';
      raw.updated_at = nowSql();
      saveState(st);
      return { product_image: '', item: enrichItem(st, raw) } as T;
    }

    const file = options.body instanceof FormData ? options.body.get('image') : null;
    if (!(file instanceof File)) {
      throw httpError('No image file provided.', 400);
    }
    const dataUrl = await compressImageFileToDataUrl(file, 640, 0.82);
    raw.product_image = dataUrl;
    raw.updated_at = nowSql();
    saveState(st);
    return { product_image: dataUrl, item: enrichItem(st, raw) } as T;
  }

  const itemIdMatch = pathname.match(/^\/api\/items\/(\d+)$/);
  if (itemIdMatch) {
    const id = Number(itemIdMatch[1]);
    const raw = st.items.find((i) => i.id === id && i.is_active === 1);
    if (!raw) throw httpError('Inventory item not found.', 404);
    if (method === 'GET') {
      const base = (st.settings.public_base_url || getDefaultPublicBaseUrl()).replace(/\/+$/, '');
      return {
        item: enrichItem(st, raw),
        scanUrl: `${base}/#/scan/${encodeURIComponent(raw.qr_code)}`,
        transactions: st.transactions.filter((t) => t.item_id === id).slice(0, 25),
        orders: st.orders.filter((o) => o.item_id === id).slice(0, 15),
      } as T;
    }
    if (method === 'PUT') {
      if (!user || (user.role !== 'admin' && user.role !== 'approver')) {
        throw httpError('Insufficient permissions.', 403);
      }
      if (body.qr_code && String(body.qr_code).trim() !== raw.qr_code) {
        const clash = st.items.find(
          (i) => i.id !== id && i.qr_code.toLowerCase() === String(body.qr_code).trim().toLowerCase()
        );
        if (clash) throw httpError(`QR code "${body.qr_code}" is already in use.`, 409);
      }
      raw.site_id = body.site_id !== undefined ? Number(body.site_id) : raw.site_id;
      if (body.title !== undefined) raw.title = String(body.title).trim();
      if (body.product_number !== undefined) raw.product_number = String(body.product_number).trim();
      if (body.manufacturer !== undefined) raw.manufacturer = String(body.manufacturer).trim();
      if (body.vendor !== undefined) raw.vendor = String(body.vendor).trim();
      if (body.unit_of_issue !== undefined) raw.unit_of_issue = String(body.unit_of_issue).trim().toUpperCase();
      if (body.type_of_brace !== undefined) raw.type_of_brace = String(body.type_of_brace).trim();
      if (body.bin_location !== undefined) raw.bin_location = String(body.bin_location).trim();
      if (body.on_hand_quantity !== undefined) raw.on_hand_quantity = Math.max(0, Number(body.on_hand_quantity));
      if (body.maximum_quantity !== undefined) raw.maximum_quantity = Math.max(1, Number(body.maximum_quantity));
      if (body.reorder_limit !== undefined) raw.reorder_limit = Math.max(0, Number(body.reorder_limit));
      if (body.unit_cost !== undefined) raw.unit_cost = Math.max(0, Number(body.unit_cost));
      if (body.qr_code !== undefined) raw.qr_code = String(body.qr_code).trim();
      if (body.barcode_value !== undefined) raw.barcode_value = String(body.barcode_value).trim();
      if (body.alert_email !== undefined) raw.alert_email = String(body.alert_email).trim();
      if (body.product_image !== undefined) raw.product_image = String(body.product_image).trim();
      if (body.notes !== undefined) raw.notes = String(body.notes).trim();
      if (raw.on_hand_quantity > raw.reorder_limit) {
        raw.alert_email_sent = 0;
        cancelMockPendingAlert(st, raw.id);
      }
      raw.updated_at = nowSql();
      saveState(st);
      const base = (st.settings.public_base_url || getDefaultPublicBaseUrl()).replace(/\/+$/, '');
      return {
        item: enrichItem(st, raw),
        scanUrl: `${base}/#/scan/${encodeURIComponent(raw.qr_code)}`,
      } as T;
    }
    if (method === 'DELETE') {
      if (!user || user.role !== 'admin') throw httpError('Admin role required.', 403);
      raw.is_active = 0;
      raw.updated_at = nowSql();
      saveState(st);
      return { ok: true } as T;
    }
  }

  // ---------- ORDERS ----------
  if (pathname === '/api/orders' && method === 'GET') {
    const statusFilter = params.get('status') || 'all';
    const siteId = params.get('siteId') ? Number(params.get('siteId')) : undefined;
    const search = (params.get('search') || '').trim().toLowerCase();

    const counts: Record<string, number> = {
      all: st.orders.length,
      pending: 0,
      approved: 0,
      disapproved: 0,
      ordered: 0,
      received: 0,
    };
    for (const o of st.orders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
    }

    const orderPriority: Record<string, number> = {
      pending: 1,
      approved: 2,
      ordered: 3,
      received: 4,
      disapproved: 5,
    };

    const orders = st.orders
      .map((o) => enrichOrder(st, o))
      .filter((o) => (statusFilter === 'all' ? true : o.status === statusFilter))
      .filter((o) => (!siteId ? true : o.site_id === siteId))
      .filter((o) => {
        if (!search) return true;
        return [o.order_number, o.item_title, o.item_product_number, o.vendor].some((f) =>
          f.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => (orderPriority[a.status] || 9) - (orderPriority[b.status] || 9) || b.id - a.id);

    return { orders, counts } as T;
  }

  if (pathname === '/api/orders' && method === 'POST') {
    if (!user) throw httpError('Please sign in to submit an order.', 401);
    const item = st.items.find((i) => i.id === Number(body.item_id) && i.is_active === 1);
    if (!item) throw httpError('Inventory item not found.', 404);
    const qty = Math.max(1, Number(body.requested_quantity) || 1);
    const ts = nowSql();
    const order: MockOrderRecord = {
      id: st.nextOrderId++,
      order_number: nextOrderNumber(st),
      item_id: item.id,
      site_id: item.site_id,
      trigger_source: 'manual',
      status: 'pending',
      requested_quantity: qty,
      approved_quantity: null,
      received_quantity: null,
      quantity_at_request: item.on_hand_quantity,
      par_limit_at_request: item.reorder_limit,
      vendor: item.vendor,
      unit_cost: item.unit_cost,
      estimated_total: Number((qty * item.unit_cost).toFixed(2)),
      requested_by_user_id: user.id,
      requested_by_name: user.name,
      reviewed_by_user_id: null,
      reviewed_by_name: null,
      reviewed_at: null,
      decision_notes: String(body.decision_notes || '').trim(),
      po_reference: '',
      ordered_at: null,
      received_at: null,
      created_at: ts,
      updated_at: ts,
    };
    st.orders.unshift(order);
    saveState(st);
    return { order: enrichOrder(st, order) } as T;
  }

  const orderActionMatch = pathname.match(/^\/api\/orders\/(\d+)\/(approve|disapprove|mark-ordered|receive)$/);
  if (orderActionMatch && method === 'POST') {
    const id = Number(orderActionMatch[1]);
    const action = orderActionMatch[2];
    const order = st.orders.find((o) => o.id === id);
    if (!order) throw httpError('Order not found.', 404);
    if (!user) throw httpError('Authentication required.', 401);
    if (action !== 'receive' && user.role !== 'admin' && user.role !== 'approver') {
      throw httpError('Only Approvers or Admins can approve, disapprove, or mark orders ordered.', 403);
    }

    const ts = nowSql();
    if (action === 'approve') {
      const approvedQty = Math.max(1, Number(body.approved_quantity) || order.requested_quantity);
      order.status = 'approved';
      order.approved_quantity = approvedQty;
      order.estimated_total = Number((approvedQty * order.unit_cost).toFixed(2));
      order.reviewed_by_user_id = user.id;
      order.reviewed_by_name = user.name;
      order.reviewed_at = ts;
      order.decision_notes = String(body.decision_notes || '').trim();
      order.updated_at = ts;
      saveState(st);
      return { order: enrichOrder(st, order) } as T;
    }
    if (action === 'disapprove') {
      order.status = 'disapproved';
      order.reviewed_by_user_id = user.id;
      order.reviewed_by_name = user.name;
      order.reviewed_at = ts;
      order.decision_notes = String(body.decision_notes || '').trim();
      order.updated_at = ts;
      saveState(st);
      return { order: enrichOrder(st, order) } as T;
    }
    if (action === 'mark-ordered') {
      order.status = 'ordered';
      order.po_reference = String(body.po_reference || '').trim();
      order.ordered_at = ts;
      order.updated_at = ts;
      const item = st.items.find((i) => i.id === order.item_id);
      if (item) item.reorder_date = todayIso();
      saveState(st);
      return { order: enrichOrder(st, order) } as T;
    }
    if (action === 'receive') {
      const item = st.items.find((i) => i.id === order.item_id && i.is_active === 1);
      if (!item) throw httpError('Linked inventory item not found.', 404);
      const recvQty = Math.max(
        1,
        Number(body.received_quantity) || order.approved_quantity || order.requested_quantity
      );
      order.status = 'received';
      order.received_quantity = recvQty;
      order.received_at = ts;
      order.updated_at = ts;
      const stockUpdate = performQuantityUpdate(
        st,
        item.id,
        item.on_hand_quantity + recvQty,
        'restock',
        user,
        String(body.notes || '').trim() || `Received order ${order.order_number} (+${recvQty})`
      );
      return { order: enrichOrder(st, order), stockUpdate } as T;
    }
  }

  // ---------- DASHBOARD ----------
  if (pathname === '/api/dashboard' && method === 'GET') {
    const siteId = params.get('siteId') ? Number(params.get('siteId')) : undefined;
    const allEnriched = st.items.filter((i) => i.is_active === 1).map((i) => enrichItem(st, i));
    const items = siteId ? allEnriched.filter((i) => i.site_id === siteId) : allEnriched;
    const lowStock = items.filter((i) => i.quantity_status === 'low_stock');
    const outOfStock = items.filter((i) => i.quantity_status === 'out_of_stock');
    const healthy = items.filter((i) => i.quantity_status === 'in_stock');

    const siteOrders = siteId ? st.orders.filter((o) => o.site_id === siteId) : st.orders;
    const pendingOrders = siteOrders
      .filter((o) => o.status === 'pending')
      .map((o) => enrichOrder(st, o))
      .slice(0, 6);

    const recentTransactions = st.transactions
      .filter((t) => !siteId || t.site_id === siteId)
      .slice(0, 10)
      .map((t) => enrichTx(st, t));

    const recentAlerts = st.alerts
      .filter((a) => !siteId || a.site_id === siteId)
      .slice(0, 6)
      .map((a) => enrichAlert(st, a));

    const siteSummary = st.sites
      .filter((s) => s.is_active === 1)
      .map((s) => {
        const sItems = allEnriched.filter((i) => i.site_id === s.id);
        const low = sItems.filter((i) => i.quantity_status === 'low_stock').length;
        const out = sItems.filter((i) => i.quantity_status === 'out_of_stock').length;
        return { ...s, totalItems: sItems.length, lowStock: low, outOfStock: out, healthy: sItems.length - low - out };
      });

    return {
      kpis: {
        totalSkus: items.length,
        totalUnits: items.reduce((a, b) => a + b.on_hand_quantity, 0),
        totalValue: Number(items.reduce((a, b) => a + b.on_hand_quantity * b.unit_cost, 0).toFixed(2)),
        healthyCount: healthy.length,
        lowStockCount: lowStock.length,
        outOfStockCount: outOfStock.length,
        pendingOrdersCount: siteOrders.filter((o) => o.status === 'pending').length,
        approvedOrdersCount: siteOrders.filter((o) => o.status === 'approved' || o.status === 'ordered').length,
      },
      attentionItems: [...outOfStock, ...lowStock].slice(0, 8),
      pendingOrders,
      recentTransactions,
      recentAlerts,
      siteSummary,
    } as T;
  }

  // ---------- SITES ----------
  if (pathname === '/api/sites' && method === 'GET') {
    return { sites: st.sites } as T;
  }
  if (pathname === '/api/sites' && method === 'POST') {
    if (!user || user.role !== 'admin') throw httpError('Admin role required.', 403);
    const code = String(body.code || '').trim().toUpperCase();
    if (st.sites.some((s) => s.code.toUpperCase() === code)) {
      throw httpError(`Site code "${code}" already exists.`, 409);
    }
    const site: Site = {
      id: st.nextSiteId++,
      code,
      name: String(body.name || '').trim(),
      address: String(body.address || '').trim(),
      default_alert_email: String(body.default_alert_email || '').trim(),
      is_active: 1,
      created_at: nowSql(),
    };
    st.sites.push(site);
    saveState(st);
    return { site } as T;
  }
  const siteIdMatch = pathname.match(/^\/api\/sites\/(\d+)$/);
  if (siteIdMatch && method === 'PUT') {
    if (!user || user.role !== 'admin') throw httpError('Admin role required.', 403);
    const s = st.sites.find((x) => x.id === Number(siteIdMatch[1]));
    if (!s) throw httpError('Site not found.', 404);
    if (body.name !== undefined) s.name = String(body.name).trim();
    if (body.address !== undefined) s.address = String(body.address).trim();
    if (body.default_alert_email !== undefined) s.default_alert_email = String(body.default_alert_email).trim();
    if (body.is_active !== undefined) s.is_active = body.is_active ? 1 : 0;
    saveState(st);
    return { site: s } as T;
  }

  // ---------- USERS ----------
  if (pathname === '/api/users' && method === 'GET') {
    if (!user || user.role !== 'admin') throw httpError('Admin role required.', 403);
    const users = st.users.map(({ password: _p, pin: _pn, ...u }) => {
      const site = u.site_id ? st.sites.find((s) => s.id === u.site_id) : undefined;
      return { ...u, site_name: site?.name, site_code: site?.code };
    });
    return { users } as T;
  }
  if (pathname === '/api/users' && method === 'POST') {
    if (!user || user.role !== 'admin') throw httpError('Admin role required.', 403);
    const email = String(body.email || '').trim().toLowerCase();
    if (st.users.some((u) => u.email.toLowerCase() === email)) {
      throw httpError('A user with that email already exists.', 409);
    }
    const pinStr = String(body.pin || '').trim();
    const newUser: MockUserRecord = {
      id: st.nextUserId++,
      name: String(body.name || '').trim(),
      email,
      password: String(body.password || 'staff123'),
      role: (body.role as UserRole) || 'staff',
      site_id: body.site_id ? Number(body.site_id) : null,
      pin: pinStr,
      has_pin: pinStr.length >= 4 ? 1 : 0,
      is_active: 1,
      created_at: nowSql(),
    };
    st.users.push(newUser);
    saveState(st);
    const { password: _p, pin: _pn, ...safeUser } = newUser;
    return { user: safeUser } as T;
  }
  const userDeleteMatch = pathname.match(/^\/api\/users\/(\d+)$/);
  if (userDeleteMatch && method === 'DELETE') {
    if (!user) throw httpError('Authentication required.', 401);
    if (user.role !== 'admin') throw httpError('Admin role required.', 403);
    const id = Number(userDeleteMatch[1]);
    const idx = st.users.findIndex((u) => u.id === id);
    if (idx === -1) throw httpError('User not found.', 404);
    const target = st.users[idx];
    if (user.id === id) {
      throw httpError('You cannot remove your own administrator account.', 400);
    }
    if (target.role === 'admin' && target.is_active === 1) {
      const otherAdmins = st.users.filter((u) => u.role === 'admin' && u.is_active === 1 && u.id !== id);
      if (otherAdmins.length === 0) {
        throw httpError('Cannot remove the last active administrator account.', 400);
      }
    }
    const confirmName = String(body.confirm_name || '').trim();
    if (!confirmName || confirmName !== target.name.trim()) {
      throw httpError("Confirmation name does not match the employee's full name.", 400);
    }
    st.users.splice(idx, 1);
    for (const o of st.orders) {
      if (o.requested_by_user_id === id) o.requested_by_user_id = null;
      if (o.reviewed_by_user_id === id) o.reviewed_by_user_id = null;
    }
    saveState(st);
    return {
      ok: true,
      removedUser: { id: target.id, name: target.name, email: target.email },
    } as T;
  }

  // ---------- ALERTS & TRANSACTIONS ----------
  if (pathname === '/api/alerts' && method === 'GET') {
    return {
      alerts: st.alerts.map((a) => enrichAlert(st, a)),
      pendingAlerts: listMockPendingAlerts(st),
    } as T;
  }
  const pendingSendMatch = pathname.match(/^\/api\/alerts\/pending\/(\d+)\/send-now$/);
  if (pendingSendMatch && method === 'POST') {
    if (!user) throw httpError('Authentication required.', 401);
    if (user.role !== 'admin' && user.role !== 'approver') {
      throw httpError('Admin or Approver role required.', 403);
    }
    const itemId = Number(pendingSendMatch[1]);
    const res = finalizeMockParAlert(st, itemId, user);
    if (!res.item) throw httpError('Inventory item not found.', 404);
    return { ok: true, ...res } as T;
  }
  const pendingCancelMatch = pathname.match(/^\/api\/alerts\/pending\/(\d+)$/);
  if (pendingCancelMatch && method === 'DELETE') {
    if (!user) throw httpError('Authentication required.', 401);
    if (user.role !== 'admin' && user.role !== 'approver') {
      throw httpError('Admin or Approver role required.', 403);
    }
    const itemId = Number(pendingCancelMatch[1]);
    const cancelled = cancelMockPendingAlert(st, itemId);
    saveState(st);
    return { ok: true, cancelled } as T;
  }
  if (pathname === '/api/alerts/test' && method === 'POST') {
    const email = String(body.recipient_email || st.settings.default_alert_email).trim();
    const id = st.nextAlertId++;
    const ts = nowSql();
    st.alerts.unshift({
      id,
      item_id: null,
      order_id: null,
      site_id: null,
      recipient_email: email,
      subject: '[TEST] Stanford Health Care O&P — SMTP Alert Verification',
      body_text: 'Verification alert from Stanford Health Care O&P Central Inventory.',
      body_html:
        '<div style="font-family:sans-serif;max-width:540px"><h2>Alert Verification Logged</h2><p>In static GitHub Pages mode, low-stock emails are captured in this Alert Outbox. Deploy the Node/Docker server with SMTP credentials for live external email dispatch.</p></div>',
      delivery_status: 'logged_preview',
      error_message: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
      sent_at: ts,
    });
    saveState(st);
    return {
      result: {
        alertId: id,
        recipientEmail: email,
        subject: '[TEST] Stanford Health Care O&P — SMTP Alert Verification',
        deliveryStatus: 'logged_preview',
        errorMessage: 'Static GitHub Pages demo (stored in Alert Outbox preview)',
      },
    } as T;
  }
  if (pathname === '/api/transactions' && method === 'GET') {
    const siteId = params.get('siteId') ? Number(params.get('siteId')) : undefined;
    const limit = Math.min(200, Math.max(10, Number(params.get('limit') || 80)));
    const transactions = st.transactions
      .filter((t) => !siteId || t.site_id === siteId)
      .slice(0, limit)
      .map((t) => enrichTx(st, t));
    return { transactions } as T;
  }

  // ---------- SETTINGS ----------
  if (pathname === '/api/settings' && method === 'GET') {
    const { smtp_pass: _pw, ...safeSettings } = st.settings;
    return { settings: safeSettings } as T;
  }
  if (pathname === '/api/settings' && method === 'PUT') {
    if (!user || user.role !== 'admin') throw httpError('Admin role required.', 403);
    const keys: Array<
      | 'organization_name'
      | 'public_base_url'
      | 'default_alert_email'
      | 'smtp_host'
      | 'smtp_port'
      | 'smtp_secure'
      | 'smtp_user'
      | 'smtp_from'
    > = [
      'organization_name',
      'public_base_url',
      'default_alert_email',
      'smtp_host',
      'smtp_port',
      'smtp_secure',
      'smtp_user',
      'smtp_from',
    ];
    for (const k of keys) {
      if (body[k] !== undefined) {
        st.settings[k] = String(body[k]).trim();
      }
    }
    if (body.alert_grace_minutes !== undefined) {
      const n = Number(body.alert_grace_minutes);
      st.settings.alert_grace_minutes = String(Number.isFinite(n) ? Math.min(120, Math.max(0, Math.round(n))) : 10);
    }
    if (body.alert_cooldown_hours !== undefined) {
      const n = Number(body.alert_cooldown_hours);
      st.settings.alert_cooldown_hours = String(Number.isFinite(n) ? Math.min(168, Math.max(0, Math.round(n))) : 24);
    }
    if (body.suppress_alerts_with_open_order !== undefined) {
      st.settings.suppress_alerts_with_open_order =
        body.suppress_alerts_with_open_order === false ||
        String(body.suppress_alerts_with_open_order).trim().toLowerCase() === 'false'
          ? 'false'
          : 'true';
    }
    if (body.smtp_pass && String(body.smtp_pass).trim()) {
      st.settings.smtp_pass_configured = true;
    }
    saveState(st);
    return { ok: true } as T;
  }

  throw httpError(`Endpoint not implemented in static demo mode: ${method} ${pathname}`, 404);
}
