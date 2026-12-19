import React from 'react';
import type { QuantityStatus, OrderStatus } from '../types';

export const StockStatusBadge: React.FC<{ status: QuantityStatus }> = ({ status }) => {
  if (status === 'out_of_stock') {
    return <span className="badge badge-danger">Out of Stock</span>;
  }
  if (status === 'low_stock') {
    return <span className="badge badge-warn">Low · At/Below Par</span>;
  }
  return <span className="badge badge-ok">In Stock</span>;
};

export const OrderStatusBadge: React.FC<{ status: OrderStatus }> = ({ status }) => {
  switch (status) {
    case 'pending':
      return <span className="badge badge-warn">Pending Approval</span>;
    case 'approved':
      return <span className="badge badge-info">Approved</span>;
    case 'ordered':
      return <span className="badge badge-info">Ordered</span>;
    case 'received':
      return <span className="badge badge-ok">Received</span>;
    case 'disapproved':
      return <span className="badge badge-danger">Disapproved</span>;
  }
};

export const StockMeter: React.FC<{
  onHand: number;
  par: number;
  max: number;
  unit: string;
}> = ({ onHand, par, max, unit }) => {
  const safeMax = Math.max(max, onHand, par, 1);
  const pct = Math.min(100, Math.round((onHand / safeMax) * 100));
  const parPct = Math.min(98, Math.max(2, Math.round((par / safeMax) * 100)));
  const fillClass = onHand <= 0 ? 'danger' : onHand <= par ? 'warn' : 'ok';

  return (
    <div className="stock-meter">
      <div className="stock-meter-nums mono">
        <strong>
          {onHand} {unit}
        </strong>
        <span style={{ color: 'var(--text-muted)' }}>
          Par {par} / Max {max}
        </span>
      </div>
      <div className="stock-meter-track" title={`On-hand: ${onHand}, Par Limit: ${par}, Max: ${max}`}>
        <div className={`stock-meter-fill ${fillClass}`} style={{ width: `${pct}%` }} />
        <div className="stock-meter-par" style={{ left: `${parPct}%` }} />
      </div>
    </div>
  );
};
