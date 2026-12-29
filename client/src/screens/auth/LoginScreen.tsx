import AuthFormScreen from './AuthFormScreen';
import type { AuthFormScreenProps } from './AuthFormScreen';

export default function LoginScreen(props: Omit<AuthFormScreenProps, 'mode'>) {
  return <AuthFormScreen {...props} mode="login" />;
}
