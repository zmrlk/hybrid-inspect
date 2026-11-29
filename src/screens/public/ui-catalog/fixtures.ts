import type { IconName, NavItem, StepState, TabItem } from '../../../ui';

export const steps = ['Arrive', 'Capture', 'Check', 'Leaves', 'Decision', 'Close'].map((label, i) => ({
  label, state: (i < 3 ? 'done' : i === 3 ? 'current' : 'todo') as StepState,
}));

export const visits = [
  { time: '08:30', title: 'Tavmelby AW-9', status: 'In progress · Leaves', serial: 'AW9-25-1182', tone: 'attention', image: '/demo/heat-pump/images/hp-01.png', href: '#/tech/approve' },
  { time: '10:00', title: 'Brevaro Duo 2', status: 'Scheduled', serial: 'BD2-24-0457', tone: 'neutral', image: '/demo/espresso/images/leak.png', href: '#/tech/decision' },
  { time: '10:15', title: 'Halvorn HX-850', status: 'STOP · Claim ready', serial: 'HX850-26-0186', tone: 'stop', image: '/demo/images/case-10.png', href: '#/tech/case' },
  { time: '12:00', title: 'Halvorn HX-1200 Mk II', status: 'Serial unreadable', tone: 'attention', image: '/demo/images/case-05.png', href: '#/tech/check' },
] as const;

export const tabs: TabItem[] = [
  { href: '#/tech/today', label: 'Today', icon: 'home', current: true },
  { href: '#/tech/customers', label: 'Customers', icon: 'customers' },
  { href: '#/tech/messages', label: 'Messages', icon: 'messages', badge: 2 },
  { href: '#/tech/profile', label: 'Profile', icon: 'profile', badge: 0 },
];

export const nav: NavItem[] = [
  { href: '#/network/queue', label: 'Cases & claims', icon: 'doc', count: 4, current: true },
  { href: '#/network/devices', label: 'Devices', icon: 'chip', count: 12 },
  { href: '#/network/partners', label: 'Partners', icon: 'customers', count: 5 },
  { href: '#/network/library', label: 'Library', icon: 'doc', count: 2 },
  { href: '#/network/parts', label: 'Parts', icon: 'box', count: 3 },
];

export const claims = [
  { id: 'C-2291', device: 'Halvorn HX-850', serial: 'HX850-26-0186', state: 'STOP · SR-04', reason: 'Dry-running · Pump locked out', tone: 'danger' },
  { id: 'C-2290', device: 'Halvorn HX-1200 Mk II', serial: 'Unreadable', state: 'Missing photo', reason: 'Glare on nameplate', tone: 'attention' },
  { id: 'C-2288', device: 'Brevaro Duo 2', serial: 'BD2-24-0457', state: 'Fixed', reason: 'Gasket BRV-GSK-58 restock', tone: 'success' },
  { id: 'C-2284', device: 'Tavmelby AW-9', serial: 'AW9-25-1182', state: 'Fixed', reason: 'Coil cleaned · ΔT 5.1 K', tone: 'success' },
] as const;

export const events = [
  { id: 'readback', initials: 'RB', time: '08:48', title: 'Controller read-back verified', detail: 'E-HP cleared · ΔT 11.2 K → 5.1 K · Fan 780 rpm' },
  { id: 'diagnosis', initials: 'AI', time: '08:36', title: 'Cloud diagnosis · Procedure FA-104', detail: 'Cited AW-9 Manual p. 14 & Warranty p. 3 (Covered)', emphasis: true },
  { id: 'export', initials: 'SR', time: '08:34', title: 'Masked export approved (96 KB)', detail: '2 masks applied · 2.84 MB raw photo & Wi-Fi keys kept on device' },
];

export const shortcuts: { label: string; icon: IconName; href?: string; count?: number; disabled?: boolean }[] = [
  { label: 'New job', icon: 'plus', href: '#/tech/today' },
  { label: 'Add customer', icon: 'customers', href: '#/tech/customers' },
  { label: 'Manual', icon: 'book', href: '#/tech/decision', count: 3 },
  { label: 'Ask service network', icon: 'messages', href: '#/tech/messages', count: 128 },
  { label: 'Device log', icon: 'terminal', disabled: true },
  { label: 'Payment', icon: 'clock', href: '#/tech/close', count: 0 },
];

export const stats: { label: string; value: string | null; icon: IconName; tone?: 'neutral' | 'success' | 'attention' | 'stop' }[] = [
  { label: 'Visits', value: '3', icon: 'today' },
  { label: 'Devices', value: '2', icon: 'device' },
  { label: 'Unpaid', value: '120.00 EUR', icon: 'clock', tone: 'attention' },
  { label: 'Last payment', value: null, icon: 'check' },
];

export const aiSteps: { id: string; title: string; eyebrow?: string; state: 'done' | 'running' | 'waiting' | 'stop'; time?: string; date?: string }[] = [
  { id: 'device', eyebrow: 'On device · Gemini Nano', title: 'Recognised Halvorn HX-1200 Mk II Variable-Speed Dual-Seal washer', state: 'done', time: '10:41', date: 'Today' },
  { id: 'fault', eyebrow: 'On device', title: 'Fault: door seal leak after spin', state: 'done', time: '10:41' },
  { id: 'serial', eyebrow: 'On device', title: 'Reading the serial number from the nameplate', state: 'running' },
  { id: 'manual', eyebrow: 'Network library', title: 'Finding manual pages to check', state: 'waiting' },
  { id: 'stop', eyebrow: 'Rule SR-04', title: 'Mains cable damaged: stop before opening', state: 'stop', time: '10:43', date: '29 Nov 2026' },
];

export const sources: { value: string; title: string; detail?: string; metric?: string; metricDetail?: string; metricTone?: 'neutral' | 'success' | 'attention' | 'stop'; tags?: { text: string; tone?: 'neutral' | 'success' | 'attention' | 'stop' }[]; best?: boolean }[] = [
  { value: 'manual-p14', title: 'HX-1200 service manual', detail: 'Door seal replacement, section 6.2', metric: 'p. 14', metricDetail: 'Network library', metricTone: 'success', tags: [{ text: 'Matches serial', tone: 'success' }, { text: 'Cited' }], best: true },
  { value: 'bulletin', title: 'Service bulletin SB-2291 for Mk II units built before week 12 of 2026', detail: 'Seal batch recall', metric: 'p. 2', metricDetail: 'Network library', tags: [{ text: 'Covered' }, { text: 'No extra cost' }, { text: '1 handoff' }, { text: 'Applies to HX-1200 Mk II only' }] },
  { value: 'forum', title: 'Repair forum thread', detail: 'Outside network library', metric: '+1,240.00 EUR', metricDetail: 'Verify before use', metricTone: 'attention', tags: [{ text: 'Not verified', tone: 'attention' }] },
];

export const chartDays = Array.from({ length: 14 }, (_, i) => ({
  label: `${i + 1} Dec`,
  predicted: [42, 38, 55, 40, 61, 47, 52, 39, 44, 58, 50, 36, 49, 53][i],
  actual: i === 6 ? null : [45, 35, 60, 38, 66, 44, 0, 41, 40, 62, 48, 33, 52, 57][i],
}));
