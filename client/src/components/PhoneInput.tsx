import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface CountryCode {
  code: string;
  name: string;
  dialCode: string;
  maxLength: number;
}

const countryCodes: CountryCode[] = [
  { code: "PK", name: "Pakistan", dialCode: "+92", maxLength: 10 },
  { code: "US", name: "United States", dialCode: "+1", maxLength: 10 },
  { code: "GB", name: "United Kingdom", dialCode: "+44", maxLength: 10 },
  { code: "IN", name: "India", dialCode: "+91", maxLength: 10 },
  { code: "BD", name: "Bangladesh", dialCode: "+880", maxLength: 10 },
  { code: "AE", name: "UAE", dialCode: "+971", maxLength: 9 },
  { code: "SA", name: "Saudi Arabia", dialCode: "+966", maxLength: 9 },
  { code: "CA", name: "Canada", dialCode: "+1", maxLength: 10 },
  { code: "AU", name: "Australia", dialCode: "+61", maxLength: 9 },
  { code: "DE", name: "Germany", dialCode: "+49", maxLength: 11 },
  { code: "FR", name: "France", dialCode: "+33", maxLength: 9 },
  { code: "IT", name: "Italy", dialCode: "+39", maxLength: 10 },
  { code: "ES", name: "Spain", dialCode: "+34", maxLength: 9 },
  { code: "TR", name: "Turkey", dialCode: "+90", maxLength: 10 },
  { code: "EG", name: "Egypt", dialCode: "+20", maxLength: 10 },
];

interface PhoneInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  "data-testid"?: string;
}

export function PhoneInput({
  value,
  onChange,
  placeholder = "Phone number",
  className = "",
  id,
  "data-testid": dataTestId,
}: PhoneInputProps) {
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(countryCodes[0]);
  const [phoneNumber, setPhoneNumber] = useState("");

  // Parse initial value
  useEffect(() => {
    if (value) {
      // Try to find matching country code
      const matchingCountry = countryCodes.find(c => value.startsWith(c.dialCode));
      if (matchingCountry) {
        setSelectedCountry(matchingCountry);
        setPhoneNumber(value.substring(matchingCountry.dialCode.length).trim());
      } else {
        setPhoneNumber(value);
      }
    }
  }, [value]);

  // Detect user's country based on locale (optional)
  useEffect(() => {
    try {
      const userLocale = navigator.language || 'en-US';
      const countryCode = userLocale.split('-')[1];
      const matchingCountry = countryCodes.find(c => c.code === countryCode);
      if (matchingCountry) {
        setSelectedCountry(matchingCountry);
      }
    } catch (e) {
      // Fallback to Pakistan
      setSelectedCountry(countryCodes[0]);
    }
  }, []);

  const handlePhoneNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target.value;
    // Only allow digits
    const digitsOnly = input.replace(/\D/g, '');

    // Limit to country's max length
    const limited = digitsOnly.slice(0, selectedCountry.maxLength);

    setPhoneNumber(limited);

    // Update parent with full phone number (country code + number)
    if (limited) {
      onChange(`${selectedCountry.dialCode} ${limited}`);
    } else {
      onChange('');
    }
  };

  const handleCountryChange = (value: string) => {
    const country = countryCodes.find(c => c.code === value);
    if (country) {
      setSelectedCountry(country);
      // Update parent with new country code
      if (phoneNumber) {
        onChange(`${country.dialCode} ${phoneNumber}`);
      }
    }
  };

  return (
    <div className="flex gap-2">
      <Select value={selectedCountry.code} onValueChange={handleCountryChange}>
        <SelectTrigger className="h-12 w-[140px]">
          <SelectValue>
            {selectedCountry.dialCode}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {countryCodes.map((country) => (
            <SelectItem key={country.code} value={country.code}>
              {country.name} ({country.dialCode})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        id={id}
        type="tel"
        value={phoneNumber}
        onChange={handlePhoneNumberChange}
        placeholder={placeholder}
        className={`h-12 flex-1 ${className}`}
        data-testid={dataTestId}
        maxLength={selectedCountry.maxLength}
      />
    </div>
  );
}
