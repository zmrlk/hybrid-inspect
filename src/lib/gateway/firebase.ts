import type { InspectionGateway } from '../contracts';
import { localStatus, prepareLocalModel, reviewLocally } from '../ai/local';
import { isMaskedExport } from '../privacy/payload';

/** Cloud half of the gateway, owned by the cloud track. */
export type CloudGateway = Pick<InspectionGateway, 'reviewInCloudWithConsent' | 'resolveWarranty'>;

/** Real gateway: on-device review here, cloud calls delegated so the raw image path never touches cloud code. */
export class FirebaseGateway implements InspectionGateway {
  constructor(private readonly cloud: CloudGateway) {}

  localModelStatus = localStatus;
  prepareLocalModel = prepareLocalModel;
  // The re-check of a masked export must not report the black mask rectangles as hidden content.
  reviewLocally = (image: Blob, note: string) => reviewLocally(image, note, { masked: isMaskedExport(image) });
  reviewInCloudWithConsent: CloudGateway['reviewInCloudWithConsent'] = (image, note) => this.cloud.reviewInCloudWithConsent(image, note);
  resolveWarranty: CloudGateway['resolveWarranty'] = (payload) => this.cloud.resolveWarranty(payload);
}
