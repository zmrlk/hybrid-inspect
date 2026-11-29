import { t } from '../../../lib/i18n/index.svelte';
import { strings as s } from './strings';
import type { IconName, NavItem, StepState, TabItem } from '../../../ui';

export function catalogFixtures() {
  const steps = [t('case.step.arrive'), t('case.step.capture'), t('case.step.check'), t('case.step.leaves'), t('case.step.decision'), t('case.step.close')].map((label, i) => ({
    label, state: (i < 3 ? 'done' : i === 3 ? 'current' : 'todo') as StepState,
  }));

  const visits = [
    { time: '08:30', title: 'Tavmelby AW-9', status: s.visitInProgress, serial: 'AW9-25-1182', tone: 'attention', image: '/demo/heat-pump/images/hp-01.png', href: '#/tech/approve' },
    { time: '10:00', title: 'Brevaro Duo 2', status: s.scheduled, serial: 'BD2-24-0457', tone: 'neutral', image: '/demo/espresso/images/leak.png', href: '#/tech/decision' },
    { time: '10:15', title: 'Halvorn HX-850', status: s.claimReady, serial: 'HX850-26-0186', tone: 'stop', image: '/demo/images/case-10.png', href: '#/tech/case' },
    { time: '12:00', title: 'Halvorn HX-1200 Mk II', status: s.serialUnreadable, tone: 'attention', image: '/demo/images/case-05.png', href: '#/tech/check' },
  ] as const;

  const tabs: TabItem[] = [
    { href: '#/tech/today', label: s.today, icon: 'home', current: true },
    { href: '#/tech/customers', label: s.customers, icon: 'customers' },
    { href: '#/tech/messages', label: s.messages, icon: 'messages', badge: 2 },
    { href: '#/tech/profile', label: s.profile, icon: 'profile', badge: 0 },
  ];

  const nav: NavItem[] = [
    { href: '#/network/queue', label: s.queueTitle, icon: 'doc', count: 4, current: true },
    { href: '#/network/devices', label: s.devices, icon: 'chip', count: 12 },
    { href: '#/network/partners', label: s.partners, icon: 'customers', count: 5 },
    { href: '#/network/library', label: s.library, icon: 'doc', count: 2 },
    { href: '#/network/parts', label: s.parts, icon: 'box', count: 3 },
  ];

  const claims = [
    { id: 'C-2291', device: 'Halvorn HX-850', serial: 'HX850-26-0186', state: 'STOP · SR-04', reason: 'Dry-running · Pump locked out', tone: 'danger' },
    { id: 'C-2290', device: 'Halvorn HX-1200 Mk II', serial: s.unreadable, state: s.missingPhoto, reason: 'Glare on nameplate', tone: 'attention' },
    { id: 'C-2288', device: 'Brevaro Duo 2', serial: 'BD2-24-0457', state: s.fixed, reason: 'Gasket BRV-GSK-58 restock', tone: 'success' },
    { id: 'C-2284', device: 'Tavmelby AW-9', serial: 'AW9-25-1182', state: s.fixed, reason: 'Coil cleaned · ΔT 5.1 K', tone: 'success' },
  ] as const;

  const events = [
    { id: 'readback', initials: 'RB', time: '08:48', title: 'Controller read-back verified', detail: 'E-HP cleared · ΔT 11.2 K → 5.1 K · Fan 780 rpm' },
    { id: 'diagnosis', initials: 'AI', time: '08:36', title: 'Cloud diagnosis · Procedure FA-104', detail: 'Cited AW-9 Manual p. 14 & Warranty p. 3 (Covered)', emphasis: true },
    { id: 'export', initials: 'SR', time: '08:34', title: 'Masked export approved (96 KB)', detail: '2 masks applied · 2.84 MB raw photo & Wi-Fi keys kept on device' },
  ];

  const shortcuts: { label: string; icon: IconName; href?: string; count?: number; disabled?: boolean }[] = [
    { label: s.newJob, icon: 'plus', href: '#/tech/today' },
    { label: s.addCustomer, icon: 'customers', href: '#/tech/customers' },
    { label: s.manualTab, icon: 'book', href: '#/tech/decision', count: 3 },
    { label: s.askNetwork, icon: 'messages', href: '#/tech/messages', count: 128 },
    { label: s.deviceLog, icon: 'terminal', disabled: true },
    { label: s.payment, icon: 'clock', href: '#/tech/close', count: 0 },
  ];

  const stats: { label: string; value: string | null; icon: IconName; tone?: 'neutral' | 'success' | 'attention' | 'stop' }[] = [
    { label: s.visitsTitle, value: '3', icon: 'today' },
    { label: s.devices, value: '2', icon: 'device' },
    { label: s.unpaid, value: '120.00 EUR', icon: 'clock', tone: 'attention' },
    { label: s.lastPayment, value: null, icon: 'check' },
  ];

  const aiSteps: { id: string; title: string; eyebrow?: string; state: 'done' | 'running' | 'waiting' | 'stop'; time?: string; date?: string }[] = [
    { id: 'device', eyebrow: s.localOrigin, title: 'Recognised Halvorn HX-1200 Mk II Variable-Speed Dual-Seal washer', state: 'done', time: '10:41', date: s.today },
    { id: 'fault', eyebrow: s.onDevice, title: 'Fault: door seal leak after spin', state: 'done', time: '10:41' },
    { id: 'serial', eyebrow: s.onDevice, title: s.readingSerial, state: 'running' },
    { id: 'manual', eyebrow: s.networkLibrary, title: s.findingPages, state: 'waiting' },
    { id: 'stop', eyebrow: s.stopRule, title: 'Mains cable damaged: stop before opening', state: 'stop', time: '10:43', date: '29 Nov 2026' },
  ];

  const sources: { value: string; title: string; detail?: string; metric?: string; metricDetail?: string; metricTone?: 'neutral' | 'success' | 'attention' | 'stop'; tags?: { text: string; tone?: 'neutral' | 'success' | 'attention' | 'stop' }[]; best?: boolean }[] = [
    { value: 'manual-p14', title: 'HX-1200 service manual', detail: 'Door seal replacement, section 6.2', metric: s.sourcePage(14), metricDetail: s.networkLibrary, metricTone: 'success', tags: [{ text: s.matchesSerial, tone: 'success' }, { text: s.cited }], best: true },
    { value: 'bulletin', title: 'Service bulletin SB-2291 for Mk II units built before week 12 of 2026', detail: 'Seal batch recall', metric: s.sourcePage(2), metricDetail: s.networkLibrary, tags: [{ text: s.covered }, { text: s.noExtraCost }, { text: s.handoff }, { text: s.modelLimit }] },
    { value: 'forum', title: s.forum, detail: s.externalSource, metric: '+1,240.00 EUR', metricDetail: s.verifySource, metricTone: 'attention', tags: [{ text: s.notVerified, tone: 'attention' }] },
  ];

  const chartDays = Array.from({ length: 14 }, (_, i) => ({
    label: s.chartDay(i + 1),
    predicted: [42, 38, 55, 40, 61, 47, 52, 39, 44, 58, 50, 36, 49, 53][i],
    actual: i === 6 ? null : [45, 35, 60, 38, 66, 44, 0, 41, 40, 62, 48, 33, 52, 57][i],
  }));
  return { aiSteps, chartDays, claims, events, nav, shortcuts, sources, steps, stats, tabs, visits };
}
