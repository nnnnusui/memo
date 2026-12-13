import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Joins class names, letting a later Tailwind class override an earlier one of the same property.
 * @example
 *   cn("px-2 text-main", props.class); // props.class "px-4" wins over "px-2"
 */
export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs));
