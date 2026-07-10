import { redirect } from "next/navigation";

import ProfileSettingsForm from "@/components/ProfileSettingsForm";
import { getCurrentUser } from "@/lib/actions/auth.action";

const SettingsPage = async () => {
  const user = await getCurrentUser();

  if (!user) redirect("/sign-in");

  return <ProfileSettingsForm user={user} />;
};

export default SettingsPage;
