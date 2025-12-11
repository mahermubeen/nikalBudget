import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface MonthYearPickerProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    currentYear: number;
    currentMonth: number;
    onConfirm: (year: number, month: number) => void;
}

const MONTHS = [
    { value: 1, label: "January" },
    { value: 2, label: "February" },
    { value: 3, label: "March" },
    { value: 4, label: "April" },
    { value: 5, label: "May" },
    { value: 6, label: "June" },
    { value: 7, label: "July" },
    { value: 8, label: "August" },
    { value: 9, label: "September" },
    { value: 10, label: "October" },
    { value: 11, label: "November" },
    { value: 12, label: "December" },
];

export function MonthYearPicker({ open, onOpenChange, currentYear, currentMonth, onConfirm }: MonthYearPickerProps) {
    const [selectedYear, setSelectedYear] = useState(currentYear);
    const [selectedMonth, setSelectedMonth] = useState(currentMonth);

    // Generate year options (10 years back and 5 years forward from current year)
    const now = new Date();
    const thisYear = now.getFullYear();
    const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i);

    const handleConfirm = () => {
        onConfirm(selectedYear, selectedMonth);
        onOpenChange(false);
    };

    const handleCancel = () => {
        // Reset to current values
        setSelectedYear(currentYear);
        setSelectedMonth(currentMonth);
        onOpenChange(false);
    };

    // Update selected values when dialog opens with new current values
    const handleOpenChange = (newOpen: boolean) => {
        if (newOpen) {
            setSelectedYear(currentYear);
            setSelectedMonth(currentMonth);
        }
        onOpenChange(newOpen);
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Select Month and Year</DialogTitle>
                </DialogHeader>

                <div className="grid gap-6 py-4">
                    {/* Year Selector */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium">Year</label>
                        <Select
                            value={selectedYear.toString()}
                            onValueChange={(value) => setSelectedYear(parseInt(value))}
                        >
                            <SelectTrigger>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {years.map((year) => (
                                    <SelectItem key={year} value={year.toString()}>
                                        {year}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Month Selector - Grid Layout */}
                    <div className="space-y-2">
                        <label className="text-sm font-medium">Month</label>
                        <div className="grid grid-cols-3 gap-2">
                            {MONTHS.map((month) => (
                                <Button
                                    key={month.value}
                                    variant={selectedMonth === month.value ? "default" : "outline"}
                                    size="sm"
                                    onClick={() => setSelectedMonth(month.value)}
                                    className="w-full"
                                >
                                    {month.label.substring(0, 3)}
                                </Button>
                            ))}
                        </div>
                    </div>
                </div>

                <DialogFooter className="flex flex-row justify-end gap-2">
                    <Button variant="outline" onClick={handleCancel} className="flex-1 sm:flex-none">
                        Cancel
                    </Button>
                    <Button onClick={handleConfirm} className="flex-1 sm:flex-none">
                        Confirm
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
