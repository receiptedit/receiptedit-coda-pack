// Local live runs only. `coda execute` insists on saved credentials for any pack with user
// authentication, even for formulas where the connection is optional. This copy of the pack
// drops the authentication so the free formulas run exactly as they do in Coda for a person
// with no ReceiptEdit account connected. It is never uploaded.
import { pack as realPack } from "../pack";

export const pack = Object.assign(Object.create(Object.getPrototypeOf(realPack)), realPack, {
  defaultAuthentication: undefined,
});
