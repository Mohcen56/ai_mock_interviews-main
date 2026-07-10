import Link from "next/link";
import Image from "next/image";
import { ReactNode } from "react";
import { redirect } from "next/navigation";

import ProfileMenu from "@/components/ProfileMenu";
import { getCurrentUser } from "@/lib/actions/auth.action";

const Layout = async ({ children }: { children: ReactNode }) => {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  return (
    <div className="root-layout">
      <nav className="flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo.svg" alt="AIprep Logo" width={38} height={32} />
          <h2 className="text-primary-100">AIprep</h2>
        </Link>

        <ProfileMenu user={user} />
      </nav>

      {children}
    </div>
  );
};

export default Layout;
