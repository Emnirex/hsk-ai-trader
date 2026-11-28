"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import {
  ensureTestnet, pickDefaultWallet, readBalances, readChainId, rememberWalletRdns,
  requestAccounts, subscribeWallets, tryRevoke, walletError,
  type DiscoveredWallet, type EthereumProvider, type TokenInfo,
} from "../../lib/browser-wallet";

export type WalletHook = {
  installed: boolean | null;
  wallets: DiscoveredWallet[];
  walletName: string | null;
  address: Address | null;
  chainId: number | null;
  balances: Record<string, number>;
  busy: boolean;
  error: string;
  /** Connect a specific EIP-6963 wallet (by rdns), or the default (last used, else Rabby, else the page default). */
  connect: (rdns?: string) => Promise<void>;
  disconnect: () => Promise<void>;
  switchToTestnet: () => Promise<void>;
  refreshBalances: () => Promise<void>;
  provider: EthereumProvider | null;
};

export function useWallet(opts: { rpc: string; explorer: string; tokens: TokenInfo[] }): WalletHook {
  const { rpc, explorer, tokens } = opts;
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState<EthereumProvider | null>(null);
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const providerRef = useRef<EthereumProvider | null>(null);
  const walletsRef = useRef<DiscoveredWallet[]>([]);
  const onAccountsRef = useRef<(accs: string[]) => void>(() => {});
  const onChainRef = useRef<(hex: string) => void>(() => {});

  const refreshBalances = useCallback(async (owner?: Address | null, rpcUrl = rpc) => {
    const who = owner ?? address;
    if (!who) { setBalances({}); return; }
    try { setBalances(await readBalances(rpcUrl, who, tokensRef.current)); }
    catch (e) { setError(walletError(e)); }
  }, [address, rpc]);

  const unbind = (p: EthereumProvider | null) => {
    if (!p) return;
    p.removeListener?.("accountsChanged", onAccountsRef.current);
    p.removeListener?.("chainChanged", onChainRef.current);
  };

  const bindProvider = useCallback((p: EthereumProvider | null, name?: string | null) => {
    unbind(providerRef.current);
    providerRef.current = p;
    setProvider(p);
    if (name !== undefined) setWalletName(name ?? null);

    const onAccounts = (accs: string[]) => {
      const next = (accs?.[0] && /^0x[0-9a-fA-F]{40}$/.test(accs[0]) ? accs[0] : null) as Address | null;
      setAddress(next);
      if (!next) setBalances({});
    };
    const onChain = (hex: string) => setChainId(Number.parseInt(hex, 16));
    onAccountsRef.current = onAccounts;
    onChainRef.current = onChain;
    if (p) {
      p.on?.("accountsChanged", onAccounts);
      p.on?.("chainChanged", onChain);
    }
  }, []);

  useEffect(() => {
    const stop = subscribeWallets((list) => {
      walletsRef.current = list;
      setWallets(list);
      setInstalled(list.length > 0);
      // Silent reconnect only if this origin is already authorized on the last-used (or default) wallet.
      if (providerRef.current) return;
      const def = pickDefaultWallet(list);
      if (!def) return;
      def.provider.request({ method: "eth_accounts" }).then((accs: string[]) => {
        if (!accs?.[0] || providerRef.current) return;
        bindProvider(def.provider, def.info.name);
        setAddress(accs[0] as Address);
        readChainId(def.provider).then(setChainId).catch(() => {});
      }).catch(() => {});
    });
    return () => {
      stop();
      unbind(providerRef.current);
    };
  }, [bindProvider]);

  const tokenKey = tokens.map((t) => t.address).join(",");
  useEffect(() => {
    if (address) void refreshBalances(address);
  }, [address, chainId, refreshBalances, tokenKey]);

  const connect = async (rdns?: string) => {
    const list = walletsRef.current;
    if (!list.length) { setInstalled(false); setError("No browser wallet found. Install Rabby or MetaMask and refresh this page."); return; }
    const target = (rdns ? list.find((w) => w.info.rdns === rdns) : null) ?? pickDefaultWallet(list);
    if (!target) { setError("Choose a wallet to connect."); return; }
    setBusy(true); setError("");
    try {
      bindProvider(target.provider, target.info.name);
      await ensureTestnet(target.provider, rpc, explorer);
      const accs = await requestAccounts(target.provider);
      if (!accs[0]) throw new Error("No account was selected in the wallet.");
      rememberWalletRdns(target.info.rdns);
      setAddress(accs[0]);
      setChainId(await readChainId(target.provider));
      await refreshBalances(accs[0]);
    } catch (e) { setError(walletError(e)); }
    finally { setBusy(false); }
  };

  const switchToTestnet = async () => {
    const p = providerRef.current ?? pickDefaultWallet(walletsRef.current)?.provider ?? null;
    if (!p) return;
    setBusy(true); setError("");
    try {
      await ensureTestnet(p, rpc, explorer);
      setChainId(await readChainId(p));
    } catch (e) { setError(walletError(e)); }
    finally { setBusy(false); }
  };

  const disconnect = async () => {
    const p = providerRef.current;
    if (p) await tryRevoke(p);
    bindProvider(null, null);
    setAddress(null);
    setBalances({});
    setError("");
    setChainId(null);
  };

  return { installed, wallets, walletName, address, chainId, balances, busy, error, connect, disconnect, switchToTestnet, refreshBalances, provider };
}
