"use client";

import Image from "next/image";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { LogOut, Settings, UserRound } from "lucide-react";
import { signOut as firebaseSignOut } from "firebase/auth";

import { auth } from "@/firebase/client";
import { signOut as clearSessionCookie } from "@/lib/actions/auth.action";

interface ProfileMenuProps {
  user: User;
}

const ProfileMenu = ({ user }: ProfileMenuProps) => {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const avatarSrc = user.profileImage || "/user-avatar.jpg";

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = () => {
    startTransition(async () => {
      try {
        await firebaseSignOut(auth);
      } finally {
        await clearSessionCookie();
        router.push("/sign-in");
        router.refresh();
      }
    });
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="Open profile menu"
        aria-expanded={isOpen}
        className="flex size-11 items-center justify-center rounded-full border border-primary-200/40 bg-dark-200 p-0.5 transition hover:border-primary-200"
        onClick={() => setIsOpen((current) => !current)}
      >
        <Image unoptimized width={44} height={44}
          src={avatarSrc}
          alt={`${user.name} profile`}
          className="size-full rounded-full object-cover"
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 z-50 mt-3 w-56 overflow-hidden rounded-xl border border-light-800 bg-dark-300 shadow-2xl">
          <div className="border-b border-light-800 px-4 py-3">
            <p className="truncate font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs">{user.email}</p>
          </div>

          <Link
            href="/profile"
            className="flex items-center gap-3 px-4 py-3 text-sm font-semibold text-light-100 hover:bg-dark-200 hover:text-primary-100"
            onClick={() => setIsOpen(false)}
          >
            <UserRound className="size-4" />
            Profile
          </Link>

          <Link
            href="/settings"
            className="flex items-center gap-3 px-4 py-3 text-sm font-semibold text-light-100 hover:bg-dark-200 hover:text-primary-100"
            onClick={() => setIsOpen(false)}
          >
            <Settings className="size-4" />
            Edit Profile
          </Link>

          <button
            type="button"
            className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-light-100 hover:bg-dark-200 hover:text-primary-100 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={isPending}
            onClick={handleLogout}
          >
            <LogOut className="size-4" />
            {isPending ? "Signing out..." : "Log out"}
          </button>
        </div>
      )}
    </div>
  );
};

export default ProfileMenu;
