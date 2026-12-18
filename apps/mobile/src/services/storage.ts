import { File, Paths } from 'expo-file-system'

//Constants
import { STORAGE } from './storage.constants'

/**
 * The little the app keeps that is no secret and may outgrow the keychain: which sessions were
 * seen when. One small file each, in the app's own folder.
 */
export const StorageService = {
  loadSeen: async (): Promise<string | null> => {
    try {
      const file = new File(Paths.document, STORAGE.seen)

      return file.exists ? await file.text() : null
    } catch {
      return null
    }
  },

  saveSeen: (text: string): void => {
    try {
      const file = new File(Paths.document, STORAGE.seen)
      if (!file.exists) file.create()
      file.write(text)
    } catch {
      // Not worth failing over: what is seen next is written again.
    }
  },
}
