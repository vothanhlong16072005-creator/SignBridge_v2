import { StaffSignWorkspace } from "@/components/staff/StaffSignWorkspace";

export default async function StaffSignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StaffSignWorkspace signId={id} />;
}

