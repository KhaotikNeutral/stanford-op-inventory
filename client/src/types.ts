export type UserRole = 'admin' | 'approver' | 'staff';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  site_id: number | null;
  has_pin: boolean;
}

export interface Site {
  id: number;
  code: string;
  name: string;
  address: string;
  default_alert_email: string;
  is_active: number;
  created_at?: string;
}

export type QuantityStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface InventoryItem {
  id: number;
  site_id: number;
  site_code: string;
  site_name: string;
  site_default_alert_email: string;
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
  effective_alert_email: string;
  alert_email_sent: number;
  last_alert_sent_at: string | null;
  pending_alert_send_at: string | null;
  reorder_date: string | null;
  last_restock_date: string | null;
  product_image: string;
  notes: string;
  is_active: number;
  quantity_status: QuantityStatus;
  suggested_reorder_qty: number;
  open_order_id: number | null;
  open_order_status: string | null;
  created_at: string;
  updated_at: string;
}

export type OrderStatus = 'pending' | 'approved' | 'disapproved' | 'ordered' | 'received';

export interface OrderRecord {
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
  item_title: string;
  item_product_number: string;
  item_unit_of_issue: string;
  item_bin_location: string;
  item_current_on_hand: number;
  item_current_par: number;
  item_current_max: number;
  item_qr_code: string;
  site_code: string;
  site_name: string;
}

export interface StockTransaction {
  id: number;
  item_id: number;
  site_id: number;
  actor_name: string;
  action_type: 'qr_update' | 'manual_adjust' | 'restock' | 'initial' | 'import';
  previous_quantity: number;
  new_quantity: number;
  delta: number;
  notes: string;
  created_at: string;
  item_title?: string;
  item_product_number?: string;
  item_unit_of_issue?: string;
  site_code?: string;
  site_name?: string;
}

export interface EmailAlertRecord {
  id: number;
  item_id: number | null;
  order_id: number | null;
  site_id: number | null;
  recipient_email: string;
  subject: string;
  body_text: string;
  body_html: string;
  delivery_status: 'sent' | 'logged_preview' | 'failed';
  error_message: string;
  sent_at: string;
  item_title?: string;
  item_product_number?: string;
  order_number?: string;
  site_code?: string;
  site_name?: string;
}

export interface PendingParAlertRecord {
  item_id: number;
  scheduled_send_at: string;
  triggered_by_user_id: number | null;
  triggered_by_name: string;
  created_at: string;
  updated_at: string;
  item_title: string;
  item_product_number: string;
  qr_code: string;
  site_id: number;
  site_code: string;
  site_name: string;
  on_hand_quantity: number;
  reorder_limit: number;
  maximum_quantity: number;
  unit_of_issue: string;
  effective_alert_email: string;
}

export interface QuantityUpdateResponse {
  item: InventoryItem;
  previousQuantity: number;
  newQuantity: number;
  delta: number;
  parTriggered: boolean;
  autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null;
  emailAlert: {
    alertId: number;
    recipientEmail: string;
    subject: string;
    deliveryStatus: 'sent' | 'logged_preview' | 'failed';
    errorMessage: string;
  } | null;
  pendingAlert?: {
    scheduledSendAt: string;
    graceMinutes: number;
    recipientEmail: string;
  } | null;
  alertCancelled?: boolean;
  suppressionReason?: 'open_order' | 'cooldown' | 'already_sent' | null;
  cooldownUntil?: string | null;
}

export interface DashboardData {
  kpis: {
    totalSkus: number;
    totalUnits: number;
    totalValue: number;
    healthyCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    pendingOrdersCount: number;
    approvedOrdersCount: number;
  };
  attentionItems: InventoryItem[];
  pendingOrders: OrderRecord[];
  recentTransactions: StockTransaction[];
  recentAlerts: EmailAlertRecord[];
  siteSummary: Array<
    Site & {
      totalItems: number;
      lowStock: number;
      outOfStock: number;
      healthy: number;
    }
  >;
}

export interface AppSettings {
  organization_name: string;
  public_base_url: string;
  default_alert_email: string;
  smtp_host: string;
  smtp_port: string;
  smtp_secure: string;
  smtp_user: string;
  smtp_pass_configured: boolean;
  smtp_from: string;
  alert_grace_minutes: string;
  alert_cooldown_hours: string;
  suppress_alerts_with_open_order: string;
}

export interface UserAccount {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  site_id: number | null;
  site_name?: string;
  site_code?: string;
  has_pin: number;
  is_active: number;
  created_at: string;
}
