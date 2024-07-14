import {
    Image,
    StyleSheet,
    View,
    Platform,
    Text,
    Button,
    TextInput,
    TouchableOpacity,
  } from "react-native";
  import { SafeAreaView } from "react-native-safe-area-context";
  import { auth } from "../../firebaseConfig";
  import { useEffect, useState } from "react";
  import { useRouter } from "expo-router";
  import { signInWithEmailAndPassword } from "firebase/auth";
  
  export default function LoginScreen() {
    const router = useRouter();
  
    const [email, setEmail] = useState<string>("");
    const [password, setPassword] = useState<string>("");
    
  
    const loginUser = async () => {
      if (!email || !password) {
        alert("Please enter credentials");
      } else {
        signInWithEmailAndPassword(auth, email, password)
          .then((userCredential) => {
            alert("USER LOGGED IN");
            console.log("USER LOGGED IN", userCredential);
            router.push("/(tabs)");
          })
          .catch((err) => {
            setEmail("");
            setPassword("");
            alert("ERROR OCCURED");
            console.log(err);
          });
      }
    };
  
    return (
      <SafeAreaView>
        <Text className="mt-10 px-2 text-2xl text-center dark:text-white">
          Welcome to CARS
        </Text>
        <Text className="text-lg text-center mb-4 dark:text-white">
          Claims Adjusting & Reporting System
        </Text>
        <View>
          <TextInput
            className="text-lg bg-slate-200 text-black border-2 border-gray-500 m-2 p-2 rounded-xl "
            placeholder="E-Mail Address"
            placeholderTextColor="black"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            className="text-lg bg-slate-200 text-black border-2 border-gray-500 m-2 p-2 rounded-xl "
            placeholder="Password"
            autoCapitalize="none"
            placeholderTextColor="black"
            value={password}
            onChangeText={setPassword}
          />
        </View>
        <View className="flex flex-row justify-center items-center">
          <Text className="text-lg dark:text-white">Don't have an account?</Text>
          <Button title="Sign Up" onPress={() => router.push("/(auth)/signup")} />
        </View>
        <View className="flex flex-row justify-center items-center">
          <Text className="text-lg dark:text-white">Testing </Text>
          <Button title="Test" onPress={() => router.push("/(tabs)")} />
        </View>
        <View>
          <TouchableOpacity style={styles.button} onPress={loginUser}>
            <Text style={styles.buttonText} className="text-center">
              Login
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }
  
  const styles = StyleSheet.create({
    button: {
      marginTop: 10,
      marginHorizontal: "auto",
      maxWidth: 120,
      minWidth: 100,
      backgroundColor: "#6b21a8", // Equivalent to bg-purple-700
      paddingHorizontal: 16, // Equivalent to px-4
      paddingVertical: 12, // Equivalent to py-3
      borderRadius: 12, // Equivalent to rounded-lg
      shadowColor: "#000", // Shadow color
      shadowOffset: { width: 0, height: 2 }, // Shadow position
      shadowOpacity: 0.25, // Shadow opacity
      shadowRadius: 3.84, // Shadow blur radius
      elevation: 5, // Elevation for Android
    },
    buttonText: {
      color: "#fff", // Equivalent to text-white
      fontSize: 16, // Set text size
    },
  });
  