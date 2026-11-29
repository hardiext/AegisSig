import type { SendOptions, Transaction, VersionedTransaction } from "@solana/web3.js";

export interface SolanaWalletProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: { toBase58(): string; toString(): string } | null;
  isConnected?: boolean;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{
    publicKey: { toBase58(): string; toString(): string };
  }>;
  disconnect(): Promise<void>;
  signTransaction<T extends Transaction | VersionedTransaction>(
    transaction: T,
  ): Promise<T>;
  signAllTransactions?<T extends Transaction | VersionedTransaction>(
    transactions: T[],
  ): Promise<T[]>;
  signAndSendTransaction?<T extends Transaction | VersionedTransaction>(
    transaction: T,
    options?: SendOptions,
  ): Promise<{ signature: string }>;
  on?(
    event: "connect" | "disconnect" | "accountChanged",
    handler: (arg?: unknown) => void,
  ): void;
  removeListener?(
    event: "connect" | "disconnect" | "accountChanged",
    handler: (arg?: unknown) => void,
  ): void;
}

interface SolanaWindow extends Window {
  phantom?: { solana?: SolanaWalletProvider };
  solflare?: SolanaWalletProvider;
  backpack?: { solana?: SolanaWalletProvider } & SolanaWalletProvider;
  solana?: SolanaWalletProvider;
}

export interface DetectedWallet {
  name: string;
  provider: SolanaWalletProvider;
}

export function detectAvailableWallets(): DetectedWallet[] {
  if (typeof window === "undefined") {
    return [];
  }

  const win = window as SolanaWindow;
  const detected: DetectedWallet[] = [];
  const seen = new Set<SolanaWalletProvider>();

  const addIfPresent = (name: string, provider?: SolanaWalletProvider) => {
    if (provider && typeof provider.connect === "function" && !seen.has(provider)) {
      seen.add(provider);
      detected.push({ name, provider });
    }
  };

  addIfPresent("Phantom", win.phantom?.solana);
  addIfPresent("Solflare", win.solflare);
  addIfPresent("Backpack", win.backpack?.solana ?? win.backpack);

  if (win.solana && !seen.has(win.solana)) {
    const inferredName = win.solana.isPhantom
      ? "Phantom"
      : win.solana.isSolflare
        ? "Solflare"
        : win.solana.isBackpack
          ? "Backpack"
          : "Solana Wallet";
    addIfPresent(inferredName, win.solana);
  }

  return detected;
}

export function getWalletProviderByName(
  preferredName?: string,
): DetectedWallet | null {
  const wallets = detectAvailableWallets();
  if (wallets.length === 0) {
    return null;
  }

  if (preferredName) {
    const match = wallets.find(
      (wallet) => wallet.name.toLowerCase() === preferredName.toLowerCase(),
    );
    if (match) {
      return match;
    }
  }

  return wallets[0];
}
