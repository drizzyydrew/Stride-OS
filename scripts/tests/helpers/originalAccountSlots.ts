/** Old single-profile scenarios still use their own mocked native I/O. */
export function originalAccountSlots(accountAsyncStorage?: unknown) {
  return {
    accountAsyncStorage,
    initializeLocalAccountSlots: async () => {},
    findOtherLocalAccountSlot: async () => null,
    isLocalAccountSwitchStaged: () => false,
    isLocalAccountSwitchFenced: () => false,
    switchedAccountCallbackFingerprint: () => undefined,
    localAccountKey: (key: string) => key,
    localAccountMediaRoot: (root: string) => root,
  };
}
