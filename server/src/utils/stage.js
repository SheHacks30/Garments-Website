export const PRODUCTION_STAGES = [
  { key: 'booked', label: 'Booked', note: 'Order confirmed and job card raised.' },
  { key: 'fabric_issued', label: 'Fabric Issued', note: 'Materials released to the atelier.' },
  { key: 'cutting', label: 'Cutting', note: 'Pattern laid and cloth cut.' },
  { key: 'stitching', label: 'Stitching', note: 'Garment under construction.' },
  { key: 'trial', label: 'Trial', note: 'Fitting appointment and notes.' },
  { key: 'alteration', label: 'Alteration', note: 'Rework following fitting.' },
  { key: 'quality_check', label: 'Quality Check', note: 'Final house inspection.' },
  { key: 'ready', label: 'Ready', note: 'Pressed and ready for collection.' },
  { key: 'delivered', label: 'Delivered', note: 'Handed to client, balance cleared.' },
  { key: 'cancelled', label: 'Cancelled', note: 'Order closed before delivery.' },
];

export const STAGE_KEYS = PRODUCTION_STAGES.map((stage) => stage.key);
export const ORDER_FLOW = PRODUCTION_STAGES.filter((s) => !['cancelled'].includes(s.key));
export const getStage = (key) => PRODUCTION_STAGES.find((stage) => stage.key === key);
export const stageIndex = (key) => PRODUCTION_STAGES.findIndex((stage) => stage.key === key);
export const stageLabel = (key) => getStage(key)?.label || key;

export const isForwardTransition = (from, to) => {
  if (to === 'cancelled') return from !== 'delivered' && from !== 'cancelled';
  if (from === 'cancelled' || from === 'delivered') return false;
  // Rework may step back to alteration/cutting with a reason.
  return stageIndex(to) > stageIndex(from) || ['alteration', 'cutting', 'stitching'].includes(to);
};
