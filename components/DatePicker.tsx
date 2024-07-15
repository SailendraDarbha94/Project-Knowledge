import { Text, Pressable, View, StyleSheet, Platform } from "react-native";
import { useRef, useState } from "react";
import DateTimePicker from "@react-native-community/datetimepicker";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";

export default function DatePicker({ handleDateChange }: any) {
  const [date, setDate] = useState(new Date(911999000000));
  const onChange = (event: any, selectedDate: any) => {
    const currentDate = selectedDate;
    //console.log(selectedDate)
    handleDateChange(currentDate);
    setDate(currentDate);
    if (Platform.OS === "android") {
      DateTimePickerAndroid.dismiss
    }

  };
  if (Platform.OS === "android") {
    const showMode = (currentMode: any | undefined) => {
      DateTimePickerAndroid.open({
        value: date,
        onChange,
        mode: "date",
        is24Hour: false,
      });
    };

    const showDatepicker = () => {
      showMode("date");
    };

    const showTimepicker = () => {
      showMode("time");
    };
    return (
      <View style={styles.androidDateTime}>
        <Pressable onPress={showDatepicker}>
          <Text>
            {date.toLocaleDateString([], {
              weekday: "short",
              year: "numeric",
              month: "short",
              day: "2-digit",
            })}
          </Text>
        </Pressable>
        {/* <Pressable onPress={showTimepicker}>
          <Text>
            {date.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
        </Pressable> */}
      </View>
    );
  } else {
    return (
      <View className="w-full h-12 mx-auto flex-row items-center justify-between text-lg  text-black py-1 rounded-xl">
        <DateTimePicker
          testID="dateTimePicker"
          value={date}
          mode="date"
          onChange={onChange}
        />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  androidDateTime: {
    flexDirection: "row",
    justifyContent: "space-around",
  },
});
