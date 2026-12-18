import { LayoutAnimation } from 'react-native'

/** How long a list takes to open or fold, in milliseconds. */
const FOLD_MS = 180

/** Has what is about to open or fold do it smoothly. Called right before the state changes. */
export const animateFold = (): void =>
  LayoutAnimation.configureNext(
    LayoutAnimation.create(
      FOLD_MS,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ),
  )
