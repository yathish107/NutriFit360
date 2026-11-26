
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { loadAppData } from "../services/storage";

type ThemeColors = {
  background: string;
  card: string;
  text: string;
  secondaryText: string;
  border: string;
};

type ThemeContextType = {
  isDark: boolean;
  setDarkMode: (value: boolean) => void;
  colors: ThemeColors;
};

const lightColors: ThemeColors = {
  background: "#E5E5E5",
  card: "#FFFFFF",
  text: "#222222",
  secondaryText: "#888888",
  border: "#EEEEEE",
};

const darkColors: ThemeColors = {
  background: "#121212",
  card: "#1E1E1E",
  text: "#FFFFFF",
  secondaryText: "#BBBBBB",
  border: "#333333",
};

const ThemeContext = createContext<ThemeContextType | undefined>(
  undefined
);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadTheme = async () => {
      try {
        const data = await loadAppData();
        if (mounted) {
          setIsDark(data.profile.darkMode ?? false);
        }
      } catch (error) {
        console.error("Could not load theme preference:", error);
      }
    };

    loadTheme();

    return () => {
      mounted = false;
    };
  }, []);

  const colors = isDark ? darkColors : lightColors;

  return (
    <ThemeContext.Provider
      value={{ isDark, setDarkMode: setIsDark, colors }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }

  return context;
}
