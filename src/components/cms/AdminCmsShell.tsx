import React, { useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Inbox,
  ShoppingCart,
  Store,
  PackageOpen,
  Boxes,
  Plane,
  Truck,
  Database,
  Users,
  Landmark,
  Settings,
} from 'lucide-react';
import {
  CmsOverview,
  CmsOrders,
  CmsQuotationQueue,
  CmsOnlineProcurement,
  CmsPhysicalShopping,
} from './AdminProcurementModules';
import {
  CmsReceiving,
  CmsPacking,
  CmsShipments,
  CmsDeliveries,
  CmsProductsAndRules,
  CmsCustomers,
  CmsFinance,
  CmsSettings,
} from './AdminFulfilmentFinanceModules';

interface AdminCmsShellProps {
  onSettingsUpdated: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const NAV_GROUPS = [
  {
    label: 'Command',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'orders', label: 'Orders', icon: ClipboardList },
      { id: 'requests', label: 'Requests', icon: Inbox },
    ],
  },
  {
    label: 'Procurement',
    items: [
      { id: 'procurement', label: 'Procurement', icon: ShoppingCart },
      { id: 'store_shopping', label: 'Store shopping', icon: Store },
    ],
  },
  {
    label: 'UK Hub & Logistics',
    items: [
      { id: 'receiving', label: 'Receiving', icon: PackageOpen },
      { id: 'packing', label: 'Packing', icon: Boxes },
      { id: 'shipments', label: 'Shipments', icon: Plane },
      { id: 'deliveries', label: 'Deliveries', icon: Truck },
    ],
  },
  {
    label: 'Intelligence & Finance',
    items: [
      { id: 'products', label: 'Products & Rules', icon: Database },
      { id: 'customers', label: 'Customers', icon: Users },
      { id: 'finance', label: 'Finance', icon: Landmark },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const AdminCmsShell: React.FC<AdminCmsShellProps> = ({ onSettingsUpdated, onNotify }) => {
  const [section, setSection] = useState('overview');
  const [role, setRole] = useState('Super Administrator');

  React.useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [section]);

  return (
    <div className="cms-shell">
      <aside className="cms-sidebar">
        <div style={{ padding: '6px 12px 14px', borderBottom: '1px solid rgba(255,255,255,0.12)', marginBottom: 6 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, color: '#fff' }}>Premier Admin</div>
          <div style={{ fontSize: 11, opacity: 0.65, marginBottom: 8 }}>Park Royal UK Hub &amp; Lagos Ops</div>
          <select
            className="strip-select"
            style={{ width: '100%' }}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option>Super Administrator</option>
            <option>Procurement Operator</option>
            <option>Physical Shopper</option>
            <option>Fulfilment Operator</option>
            <option>Customer Support</option>
            <option>Finance Administrator</option>
          </select>
        </div>

        {NAV_GROUPS.map((g) => (
          <React.Fragment key={g.label}>
            <div className="cms-sidebar-section">{g.label}</div>
            {g.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`cms-nav-btn ${section === item.id ? 'active' : ''}`}
                  onClick={() => setSection(item.id)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                    <Icon size={16} />
                    {item.label}
                  </span>
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </aside>

      <main className="cms-main">
        {section === 'overview' && <CmsOverview onJump={setSection} />}
        {section === 'orders' && <CmsOrders onNotify={onNotify} />}
        {section === 'requests' && <CmsQuotationQueue onNotify={onNotify} />}
        {section === 'procurement' && <CmsOnlineProcurement onNotify={onNotify} />}
        {section === 'store_shopping' && <CmsPhysicalShopping onNotify={onNotify} />}
        {section === 'receiving' && <CmsReceiving onNotify={onNotify} />}
        {section === 'packing' && <CmsPacking onNotify={onNotify} />}
        {section === 'shipments' && <CmsShipments onNotify={onNotify} />}
        {section === 'deliveries' && <CmsDeliveries onNotify={onNotify} />}
        {section === 'products' && <CmsProductsAndRules onNotify={onNotify} />}
        {section === 'customers' && <CmsCustomers />}
        {section === 'finance' && <CmsFinance onNotify={onNotify} />}
        {section === 'settings' && <CmsSettings onSaved={onSettingsUpdated} onNotify={onNotify} />}
      </main>
    </div>
  );
};
