/**
 * Network side of the demo sandbox beyond `contracts/examples`: partner companies, two more
 * technicians and part stock. Fictional brands and people only.
 *
 * Edge cases the screens must handle on purpose:
 * - `tech_04` holds an electrical certificate that expired before the demo date, so the
 *   approved AW-9 action (requires `electrical`) is not open to them.
 * - `van_tech_03` has no stock lines at all, and the main warehouse holds zero group gaskets.
 */
import type { Company, PartStock, Technician } from '../../../domain';

export const EXTRA_COMPANIES: Company[] = [
  { id: 'co_tech_02', name: 'BL Espresso Care', networkIds: ['net_tavmelby'], ownerTechnicianId: 'tech_02' },
  { id: 'co_tech_03', name: 'CM Pump Works', networkIds: ['net_tavmelby'], ownerTechnicianId: 'tech_03' },
];

export const EXTRA_TECHNICIANS: Technician[] = [
  {
    id: 'tech_04', networkId: 'net_tavmelby', companyId: 'co_tech_01', displayName: 'Dev R.',
    authorizations: [{ manufacturer: 'Tavmelby', family: 'heat_pump', level: 'installer_commissioning', validUntil: '2027-12-31', grantedBy: 'net_admin_01' }],
    certifications: [
      { kind: 'f_gas', grade: null, scope: null, number: 'FG-000-0004', validUntil: '2029-06-30', verifiedBy: { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' } },
      { kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-E-0004', validUntil: '2026-10-31', verifiedBy: { id: 'net_admin_01', at: '2021-10-20T09:00:00Z' } },
    ],
    vanStockId: null, uids: ['uid_tech_04'],
  },
  {
    id: 'tech_05', networkId: 'net_tavmelby', companyId: 'co_tech_02', displayName: 'Eli S.',
    authorizations: [
      { manufacturer: 'Brevaro', family: 'espresso_machine', level: 'service', validUntil: '2027-12-31', grantedBy: 'net_admin_01' },
      { manufacturer: 'Halvorn Industrial Pumps', family: 'industrial_pump', level: 'installer', validUntil: '2027-06-30', grantedBy: 'net_admin_01' },
    ],
    certifications: [{ kind: 'electrical', grade: 'E', scope: 'G1', number: 'SEP-E-0005', validUntil: '2030-02-28', verifiedBy: { id: 'net_admin_01', at: '2026-01-10T09:00:00Z' } }],
    vanStockId: 'van_tech_05', uids: ['uid_tech_05'],
  },
];

const stock = (
  id: string, location: PartStock['location'], ownerId: string, partNumber: string, name: string,
  qty: number, priceEur: number, fits: string[],
): PartStock => ({ id, networkId: 'net_tavmelby', location, ownerId, partNumber, name, qty, priceEur, fits, updatedAt: '2026-11-27T16:00:00Z' });

/** Warehouse lines are owned by the network; van lines by the technician who drives the van. */
export const EXTRA_PART_STOCK: PartStock[] = [
  stock('stock_van_tech01_aw9hc', 'van', 'tech_01', 'AW9-HC-01', 'Drain heater cable', 1, 27, ['AW-9']),
  stock('stock_wh_main_aw9hc', 'warehouse', 'net_tavmelby', 'AW9-HC-01', 'Drain heater cable', 8, 27, ['AW-9']),
  stock('stock_van_tech01_gsk58', 'van', 'tech_01', 'BRV-GSK-58', 'Group gasket 8.5 mm', 2, 6.4, ['Duo 2']),
  stock('stock_van_tech01_seal1200', 'van', 'tech_01', 'HX-SEAL-1200', 'Shaft seal kit HX-1200', 0, 88, ['HX-1200']),
  stock('stock_wh_main_imp850', 'warehouse', 'net_tavmelby', 'HX-IMP-850', 'Impeller HX-850', 2, 412, ['HX-850']),
  stock('stock_wh_main_seal1200', 'warehouse', 'net_tavmelby', 'HX-SEAL-1200', 'Shaft seal kit HX-1200', 3, 88, ['HX-1200']),
  stock('stock_wh_main_gsk58', 'warehouse', 'net_tavmelby', 'BRV-GSK-58', 'Group gasket 8.5 mm', 0, 6.4, ['Duo 2']),
  stock('stock_wh_main_aw9fan', 'warehouse', 'net_tavmelby', 'AW-FAN-9', 'Outdoor fan motor AW-9', 1, 236, ['AW-9']),
  stock('stock_van_tech05_seal1200', 'van', 'tech_05', 'HX-SEAL-1200', 'Shaft seal kit HX-1200', 1, 88, ['HX-1200']),
];
