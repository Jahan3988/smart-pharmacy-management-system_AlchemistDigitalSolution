export type AppRole = "admin" | "cashier";

export declare function canAccessPath(role: AppRole, path: string): boolean;
export declare function getRoleLabel(role: AppRole): string;
