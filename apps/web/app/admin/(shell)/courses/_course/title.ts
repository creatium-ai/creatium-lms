import { loadCourseView } from './load';

interface PageProps {
  params?: Promise<{ id?: string }>;
}

/** The page and its title share the same request-cached course. */
export async function courseName(props?: PageProps): Promise<string | undefined> {
  const view = await loadCourseView((await props?.params)?.id);
  return view.kind === 'course' ? view.course.title : undefined;
}
