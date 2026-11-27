import type { WarrantyStatus, WarrantyVerdict } from '../../lib/contracts';

/**
 * Synthetic verdicts for the fixture gateway, which only returns COVERED. Quotes come from the
 * fictional `public/demo/warranty-hx.pdf`; `worst` stresses the layout with long text and gaps.
 */
export const DEMO_VERDICTS: Record<Exclude<WarrantyStatus, 'COVERED'> | 'worst', WarrantyVerdict> = {
  NOT_COVERED: {
    status: 'NOT_COVERED',
    reason: 'The impeller vane shows scorch marks, which the warranty treats as thermal overload.',
    pdfPage: 3,
    quote: 'Thermal overload damage to the impeller is excluded. Scorch marks on an impeller vane are evidence of thermal overload.',
    parts: [{ partNumber: 'HX-IMP-850', name: 'Impeller', inStock: 0, priceEur: 215 }],
    repairSteps: ['Isolate and drain the pump', 'Replace the impeller', 'Check the motor protection settings before restart'],
    missingEvidence: [],
  },
  NEEDS_REVIEW: {
    status: 'NEEDS_REVIEW',
    reason: 'The unit is from 2024, so only the mechanical seal is covered. A manager should confirm the seal caused the leak.',
    pdfPage: 2,
    quote: 'Units from 2024 are covered for mechanical seals only.',
    parts: [{ partNumber: 'HX-SEAL-1200', name: 'Mechanical seal kit', inStock: 4, priceEur: 134 }],
    repairSteps: ['Confirm the leak source at the seal face', 'Replace the mechanical seal kit'],
    missingEvidence: [],
  },
  INSUFFICIENT_EVIDENCE: {
    status: 'INSUFFICIENT_EVIDENCE',
    reason: 'Vibration is documented, but no faulty component has been identified yet.',
    pdfPage: 1,
    quote: 'A symptom with no identified faulty component is insufficient evidence.',
    parts: [],
    repairSteps: [],
    missingEvidence: ['Close-up photo of the coupling', 'Vibration reading at full flow'],
  },
  worst: {
    status: 'INSUFFICIENT_EVIDENCE',
    reason:
      'The nameplate is partly covered by a protective sleeve, the note mentions two different symptoms that point to different components, and the serial number on the card does not match the model printed on the plate, so the claim cannot be assessed until the technician confirms which unit was inspected.',
    pdfPage: null,
    quote: null,
    parts: [
      { partNumber: 'HX-SEAL-1200-EXTENDED-SERVICE-KIT', name: 'Mechanical seal kit with extended service gaskets, O-rings and installation sleeve', inStock: 0, priceEur: 12345.5 },
      { partNumber: 'HX-BRG-1200', name: 'Bearing kit', inStock: 2, priceEur: 103 },
      { partNumber: 'HX-CPL-1200', name: 'Shaft coupling', inStock: 125, priceEur: 119 },
    ],
    repairSteps: [
      'Remove the protective sleeve from the nameplate and photograph the full plate including the serial number and production year segment',
      'Confirm which of the two symptoms was observed first',
    ],
    missingEvidence: ['Readable serial number', 'Photo of the leaking component', 'Confirmation of the unit model on site'],
  },
};
