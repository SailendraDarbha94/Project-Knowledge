import { Image, StyleSheet, Platform, Text, Button } from "react-native";

import { HelloWave } from "@/components/HelloWave";
import ParallaxScrollView from "@/components/ParallaxScrollView";
import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { SafeAreaView } from "react-native-safe-area-context";
import { signOut } from "firebase/auth";
import { auth } from "@/firebaseConfig";
import { useRouter } from "expo-router";
export default function HomeScreen() {
  return (
    <SafeAreaView>
      <Text className="bg-blue-200 text-2xl text-center">
        Hello something World
      </Text>
    </SafeAreaView>
  );
}
