"use client";

import Image from "next/image";

import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";

import { auth, storage } from "@/firebase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateUserProfile } from "@/lib/actions/auth.action";

interface ProfileSettingsFormProps {
  user: User;
}

function getSafeFileName(fileName: string) {
  return fileName.replace(/[^a-z0-9.-]/gi, "-").toLowerCase();
}

const ProfileSettingsForm = ({ user }: ProfileSettingsFormProps) => {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState(
    user.profileImage || "/user-avatar.jpg"
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSavingProfile, startSavingProfile] = useTransition();
  const [isSavingPassword, startSavingPassword] = useTransition();

  useEffect(() => {
    return () => { if (imagePreview.startsWith("blob:")) URL.revokeObjectURL(imagePreview); };
  }, [imagePreview]);

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Profile picture must be 2MB or smaller.");
      return;
    }

    setImagePreview(URL.createObjectURL(file));
    setImageFile(file);
  };

  const handleProfileSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    startSavingProfile(async () => {
      try {
        let profileImage = user.profileImage;

        if (imageFile) {
          const profileImageRef = ref(
            storage,
            `users/${user.id}/profile/${Date.now()}-${getSafeFileName(
              imageFile.name
            )}`
          );

          await uploadBytes(profileImageRef, imageFile);
          profileImage = await getDownloadURL(profileImageRef);
        }

        const result = await updateUserProfile({
          userId: user.id,
          name,
          profileImage,
        });

        if (!result.success) {
          toast.error(result.message);
          return;
        }

        toast.success(result.message);
        setImageFile(null);
        router.refresh();
      } catch (error) {
        console.error("Profile update failed:", error);
        toast.error("Failed to update profile.");
      }
    });
  };

  const handlePasswordSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    startSavingPassword(async () => {
      try {
        if (newPassword.length < 6) {
          toast.error("New password must be at least 6 characters.");
          return;
        }

        if (newPassword !== confirmPassword) {
          toast.error("New passwords do not match.");
          return;
        }

        const currentUser = auth.currentUser;
        if (!currentUser || !user.email) {
          toast.error("Please sign in again before changing your password.");
          return;
        }

        const credential = EmailAuthProvider.credential(
          user.email,
          currentPassword
        );

        await reauthenticateWithCredential(currentUser, credential);
        await updatePassword(currentUser, newPassword);

        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        toast.success("Password updated successfully.");
      } catch (error) {
        console.error("Password update failed:", error);
        toast.error("Could not update password. Check your current password.");
      }
    });
  };

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-semibold text-primary-100">
          Edit Profile
        </h1>
        <p>Update your account details and sign-in password.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <form className="card-border w-full" onSubmit={handleProfileSubmit}>
          <div className="dark-gradient flex flex-col gap-6 rounded-2xl p-6">
            <div>
              <h2>Profile Details</h2>
              <p className="mt-2 text-sm">
                Your name and photo are shown in the app.
              </p>
            </div>

            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Image unoptimized width={112} height={112}
                src={imagePreview}
                alt={`${user.name} profile preview`}
                className="size-28 rounded-full border border-primary-200/40 object-cover"
              />

              <div className="flex flex-col gap-2">
                <Label htmlFor="profile-image" className="text-light-100">
                  Profile picture
                </Label>
                <Input
                  id="profile-image"
                  type="file"
                  accept="image/*"
                  className="!h-auto !rounded-xl !bg-dark-200 py-2 text-light-100 file:mr-4 file:rounded-full file:border-0 file:bg-primary-200 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-dark-100"
                  onChange={handleImageChange}
                />
                <p className="text-xs">PNG, JPG, or WebP. Max 2MB.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="name" className="text-light-100">
                Username
              </Label>
              <Input
                id="name"
                value={name}
                className="!min-h-12 !rounded-full !bg-dark-200 !px-5 text-light-100"
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="email" className="text-light-100">
                Email
              </Label>
              <Input
                id="email"
                value={user.email}
                disabled
                className="!min-h-12 !rounded-full !bg-dark-200 !px-5 text-light-100"
              />
            </div>

            <Button
              type="submit"
              className="btn-primary w-fit"
              disabled={isSavingProfile}
            >
              {isSavingProfile ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </form>

        <form className="card-border w-full" onSubmit={handlePasswordSubmit}>
          <div className="dark-gradient flex flex-col gap-6 rounded-2xl p-6">
            <div>
              <h2>Password</h2>
              <p className="mt-2 text-sm">
                Enter your current password before setting a new one.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="current-password" className="text-light-100">
                Current password
              </Label>
              <Input
                id="current-password"
                type="password"
                value={currentPassword}
                className="!min-h-12 !rounded-full !bg-dark-200 !px-5 text-light-100"
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="new-password" className="text-light-100">
                New password
              </Label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                className="!min-h-12 !rounded-full !bg-dark-200 !px-5 text-light-100"
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirm-password" className="text-light-100">
                Confirm new password
              </Label>
              <Input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                className="!min-h-12 !rounded-full !bg-dark-200 !px-5 text-light-100"
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>

            <Button
              type="submit"
              className="btn-primary w-fit"
              disabled={isSavingPassword}
            >
              {isSavingPassword ? "Updating..." : "Update Password"}
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
};

export default ProfileSettingsForm;
