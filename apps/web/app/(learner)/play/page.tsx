import { learnerPage, learnerTitle } from '../_guard/learner-page';
import { currentTheme } from '../_themes/current';

export const generateMetadata = learnerTitle('Your course');

// Where the items of a sample course open. Real courses play on their own page.
export default learnerPage(async () => {
  const { Notice } = await currentTheme();
  return <Notice title="Your course" text="Playing this item is not connected yet." />;
});
