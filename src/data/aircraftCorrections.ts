/** Checked factual exceptions to the community export, never flight/mission assignments. */
export const AIRCRAFT_CORRECTIONS = {
  '4082A1': {
    hex: '4082A1', registration: 'G-XSAS', typeCode: 'EC45', typeFullName: 'Airbus Helicopters H145',
    operator: 'Gama Aviation', sourceName: 'Checked ChopperCheck aircraft record',
    sourceUrl: 'https://www.jetphotos.com/photo/12224114',
    checkedAt: '2026-12-04T00:00:00Z', validUntil: '2027-06-04T00:00:00Z',
    // Hex/registration confirmed by the user's FR24 aircraft screenshot and independent receiver log;
    // airframe/operator corroborated by the original photographer's caption. No photo reuse grant.
    evidence: ['https://egpf.bravehost.com/GLA/aug2026/11.html', 'https://www.jetphotos.com/photo/12224114'],
  },
} as const;
