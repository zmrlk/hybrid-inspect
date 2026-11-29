import { arrayUnion, doc, writeBatch } from 'firebase/firestore';
import { useApp } from '../../app/context.svelte';
import { DEMO_TECHNICIAN, demoDocument, type DemoClient } from '../../data/demo-session/join';
import { parse, ServiceCardSpec, type Device, type Visit, type WorkOrder } from '../../domain';
import type { DraftStore } from '../../lib/drafts/activeCaseDraft';
import scenarios from '../../../public/demo/washer/cases.json';
import pack from '../../../public/demo/washer/pack.json';
import { strings } from './strings';

export const juryScenarioId = 'wv-01';

export function restoreJuryRole() {
  const { session } = useApp();
  if (location.hash.startsWith('#/tech/') && session.membership.roleIds.includes('tech_owner')) session.setRole('tech_owner');
}

export async function prepareJuryCase(client: DemoClient, sandbox: string, drafts: DraftStore) {
  const scenario = scenarios.find(item => item.id === juryScenarioId);
  const modelPack = pack.DevicePack.find(item => item.id === scenario?.packId);
  if (!scenario || !modelPack) throw new Error(strings.washerUnavailable);
  const card = parse(ServiceCardSpec, scenario.expectedCard);
  if (!card.serialNumber) throw new Error(strings.washerUnavailable);
  const response = await fetch(scenario.file);
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error(strings.washerUnavailable);
  const rawPhoto = await response.blob();
  const now = new Date().toISOString();
  const { networkId, technicianId } = DEMO_TECHNICIAN;
  const id = scenario.id + '-' + sandbox;
  const device: Device = {
    id: 'device-' + scenario.id, networkId, packId: modelPack.id, family: 'washing_machine',
    model: modelPack.models[0], serialNumber: card.serialNumber,
    serialOnWarrantyCard: null, purchaseDate: null, commissionedAt: null, commissioningRecord: false,
    serviceHistory: [], warrantyUntil: null,
  };
  const visit: Visit = {
    id: 'visit-' + scenario.id, workOrderId: 'order-' + scenario.id, technicianId, sequence: 1,
    status: 'on_site', plannedStart: now, arrivedAt: now, completedAt: null, outcome: null, partsUsed: [], caseIds: [id],
  };
  const order: WorkOrder = {
    id: visit.workOrderId, networkId, deviceId: device.id, status: 'in_progress', priority: 'normal',
    reportedSymptom: 'Drain fault', failureAt: null, reportedAt: now, site: null, assignedTechnicianId: technicianId,
    visitIds: [visit.id], claimId: null, createdBy: { role: 'tech_owner', id: technicianId },
  };
  const root = demoDocument(client.db, sandbox);
  const batch = writeBatch(client.db);
  batch.update(doc(root, 'technicians', technicianId), {
    authorizations: arrayUnion({
      manufacturer: modelPack.manufacturer, family: device.family, level: 'installer', validUntil: null, grantedBy: client.uid,
    }),
  });
  batch.set(doc(root, 'devices', device.id), device);
  batch.set(doc(root, 'workOrders', order.id), order);
  batch.set(doc(root, 'visits', visit.id), visit);
  await batch.commit();
  await drafts.save({
    id, workOrderId: order.id, visitId: visit.id, deviceId: device.id, rawPhoto, note: scenario.note, card,
    masks: [], review: null, maskedExport: null, site: null, startedAt: now, updatedAt: now,
  });
  return id;
}
