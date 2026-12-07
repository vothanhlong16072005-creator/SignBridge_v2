import { LessonRunner } from "@/components/lesson/LessonRunner";

export default async function LessonDetailPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <LessonRunner lessonId={lessonId} />;
}

