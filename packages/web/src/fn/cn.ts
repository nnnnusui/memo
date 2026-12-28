import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * @example
 *   cn("px-2 text-main", props.class); // props.class "px-4" wins over "px-2"
 */
export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));
