import { checkDevices, registerDevice, removeDevice } from '../../../_api/devices';
import { learnerRoute } from '../../learner-route';

export const GET = learnerRoute(() => checkDevices());

export const PUT = learnerRoute(({ body }) => registerDevice(body), { body: true });

export const DELETE = learnerRoute(({ body }) => removeDevice(body), { body: true });
