export const storage = {
    get: <T>(key: string, defaultValue: T): T => {
        try {
            const saved = localStorage.getItem(key);
            if (saved) {
                return JSON.parse(saved) as T;
            }
        } catch (error) {
            console.error(`Error reading from storage for key "${key}":`, error);
        }
        return defaultValue;
    },

    set: <T>(key: string, value: T): void => {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (error) {
            console.error(`Error writing to storage for key "${key}":`, error);
        }
    },

    remove: (key: string): void => {
        localStorage.removeItem(key);
    },
};
