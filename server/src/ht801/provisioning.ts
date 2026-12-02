import { config } from '../config';
import { buildDialPlan } from './dialPlan';

/**
 * Grandstream provisioning XML. Only the FXS Port 1 Dial Plan (P4200 on the
 * HT801 V2, read from the firmware's own web UI field map) is set; every other
 * device setting is left as configured on the device.
 */
export function buildProvisioningXml(allowedNumbers: string[]): string {
  const dialPlan = buildDialPlan(allowedNumbers);
  const pValueTag = config.ht801.dialPlanPValue;

  return `<?xml version="1.0" encoding="UTF-8"?>
<gs_provision version="1">
<config version="1">
<${pValueTag}>${escapeXml(dialPlan)}</${pValueTag}>
</config>
</gs_provision>
`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
