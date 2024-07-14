import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "@react-navigation/native";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import "react-native-reanimated";
import { useColorScheme } from "@/hooks/useColorScheme";
import { ImageContext } from "../contexts/ImageContext";

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [images, setImages] = useState<any>([]);

  // Function to add a new image
  const addImage = (image: any) => {
    setImages((prevImages: any) => [...prevImages, image]);
  };

  const setNewImages = () => {
    setImages([]);
  };

  const [loaded] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
  });

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <ImageContext.Provider value={{ images, addImage, setNewImages }}>
        <Stack>
          <Stack.Screen
            name="(auth)/index"
            options={{
              headerShown: true,
              headerBackVisible: false,
              headerTitle: "CARS",
            }}
          />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" />
          <Stack.Screen
            name="(auth)/signup"
            options={{ headerShown: false, headerTitle: "Sign Up Screen" }}
          />
          <Stack.Screen
            name="camera/index"
            options={{
              headerShown: true,
              headerBackTitle: "Cancel",
              headerTitle: "Camera View",
            }}
          />
        </Stack>
      </ImageContext.Provider>
    </ThemeProvider>
  );
}
