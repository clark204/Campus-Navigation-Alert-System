import { ChangePasswordScreen } from '@/components/change-password-screen';

/** "Set a new password": the only screen while must_change_password is true (root layout). */
export default function SetPassword() {
  return <ChangePasswordScreen forced />;
}
