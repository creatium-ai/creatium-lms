import { loadBrand } from '../../../../../_api/brand';
import { readEarnedCertificate } from '../../../../../_api/private-certificate';
import { learnerRoute } from '../../../../learner-route';

/** Null for a course that gave none, which is most of them. */
export const GET = learnerRoute<unknown, { courseId: string }>(async ({ params }) => {
  const award = await readEarnedCertificate(params.courseId);
  if (!award.ok || award.data === null) {
    return award;
  }
  const { logo, look } = await loadBrand();
  return { ok: true, data: { ...award.data, brand: { picture: logo, primary: look?.mainColor } } };
});
