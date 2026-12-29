import AuthFormScreen from './AuthFormScreen';
import type { AuthFormScreenProps } from './AuthFormScreen';

export default function SignupScreen(props: Omit<AuthFormScreenProps, 'mode'>) {
  return <AuthFormScreen {...props} mode="signup" />;
}
