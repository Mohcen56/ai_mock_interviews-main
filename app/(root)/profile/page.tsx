import { redirect } from "next/navigation";

import ProfileDashboard from "@/components/ProfileDashboard";
import { getCurrentUser } from "@/lib/actions/auth.action";
import { getUserProfileStats } from "@/lib/actions/general.action";

const ProfilePage = async () => {
  const user = await getCurrentUser();

  if (!user) redirect("/sign-in");

  const stats = await getUserProfileStats(user.id);

  return <ProfileDashboard user={user} stats={stats} />;
};

export default ProfilePage;
