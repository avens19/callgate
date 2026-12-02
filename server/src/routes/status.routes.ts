import { Router } from 'express';
import * as syncState from '../db/syncState.repo';
import { getApiAccess } from '../voipms/apiAccess';
import { getVoipmsSyncInfo } from '../sync/orchestrator';
import { getDeviceStatus } from '../ht801/deviceStatus';

export const statusRouter = Router();

statusRouter.get('/', (_req, res) => {
  res.json({
    ...syncState.get(),
    voipms_api_access: getApiAccess(),
    voipms_sync: getVoipmsSyncInfo(),
    device: getDeviceStatus(),
  });
});
