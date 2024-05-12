import { Image, StyleSheet, Platform, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { db } from "../../firebaseConfig";
import { ref, get, child } from "firebase/database";
import { useEffect, useState } from "react";

export default function AuthScreen() {
  const dbRef = ref(db);

  const [data, setData] = useState<any>(null);

  useEffect(() => {
    get(child(dbRef, "challenges")).then((sai) => {
        if (sai.exists()) {
          setData(sai.val());
        }
      });
  }, []);

  return (
    <SafeAreaView>
      <Text className="bg-blue-200 text-2xl text-center">Sign Up</Text>
      <Text className="bg-blue-200 text-2xl text-center">
        {data ? data.challenger : "data not found"}
      </Text>
    </SafeAreaView>
  );
}
