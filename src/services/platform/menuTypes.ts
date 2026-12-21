export type MenuItem = { text: string; onPress: () => void; destructive?: boolean };
export type MenuRequest = { title: string; message?: string; items: MenuItem[]; cancel: string };
