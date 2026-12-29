import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

interface AppButtonProps extends Pick<PressableProps, 'accessibilityLabel' | 'accessibilityRole' | 'accessibilityState' | 'disabled' | 'onPress'> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export default function AppButton({ children, style, ...props }: AppButtonProps) {
  return (
    <Pressable {...props} style={style}>
      {children}
    </Pressable>
  );
}
