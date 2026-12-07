import { SignDetailView } from "@/components/dictionary/SignDetailView";

export default async function DictionaryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SignDetailView signId={id} />;
}

