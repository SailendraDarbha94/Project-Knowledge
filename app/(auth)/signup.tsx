import {
  Image,
  StyleSheet,
  View,
  Platform,
  Text,
  Button,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth, db } from "../../firebaseConfig";
import { ref, get, child, set } from "firebase/database";
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { createUserWithEmailAndPassword } from "firebase/auth";

export default function AuthScreen() {
  //   const dbRef = ref(db);

  //   const [data, setData] = useState<any>(null);

  //   useEffect(() => {
  //     get(child(dbRef, "challenges")).then((sai) => {
  //         if (sai.exists()) {
  //           setData(sai.val());
  //         }
  //       });
  //   }, []);
       const router = useRouter();

  const [email, setEmail] = useState<string>("");
  const [firstName, setFirstName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");

    const createNewUser = async () => {
        if(password !== confirmPassword){
            alert('Passwords do not match')
            return
        } else {
            createUserWithEmailAndPassword(auth, email, password).then((userCredential) => {
                const user = userCredential.user
                console.log(user)
                saveUserData(user.uid, firstName, lastName, user.email)
            }).catch((error) => {
                console.log(error)
            })
        }
    }
  const saveUserData = async (userId: string, firstName: string, lastName: string, email: string | null) => {
    try {
        set(ref(db, 'users/' + userId), {
            firstName: firstName,
            lastName: lastName,
            email: email
        }).then((callback) => console.log(callback)).finally(() => {
            alert('User data saved')
        })
    } catch (err) {
        console.log(err)
    }
  }

  return (
    <SafeAreaView>
      <Text className="bg-blue-300 p-2 text-2xl text-center mb-4">Register New User</Text>
      <View>
        <TextInput
          className="text-lg bg-slate-400 text-white border-2 border-gray-500 m-2 p-2 rounded-xl "
          placeholder="First Name"
          autoCapitalize="none"
          value={firstName}
          onChangeText={setFirstName}
        />
        <TextInput
          className="text-lg bg-slate-400 text-white border-2 border-gray-500 m-2 p-2 rounded-xl "
          placeholder="Last Name"
          autoCapitalize="none"
          value={lastName}
          onChangeText={setLastName}
        />
        <TextInput
          className="text-lg bg-slate-400 text-white border-2 border-gray-500 m-2 p-2 rounded-xl "
          placeholder="E-Mail Address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          className="text-lg bg-slate-400 text-white border-2 border-gray-500 m-2 p-2 rounded-xl "
          placeholder="Password"
          autoCapitalize="none"
          value={password}
          onChangeText={setPassword}
        />
        <TextInput
          className="text-lg bg-slate-400 text-white border-2 border-gray-500 m-2 p-2 rounded-xl "
          placeholder="Confirm Password"
          autoCapitalize="none"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
        />
      </View>
      <View>
        <Button title="Sign Up" onPress={createNewUser} />
      </View>
      <View>
        <Button title="Go home" onPress={() => router.push('/(tabs)')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  button: {
    fontSize: 20,
  },
});
