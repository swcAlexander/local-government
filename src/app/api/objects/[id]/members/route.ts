import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import mongoose from "mongoose";
import connectMongoDB from "@/libs/mongodb";
import Object from "@/libs/models/object";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";

export async function POST(req: Request, { params }: { params: { id: string } }) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!mongoose.isValidObjectId(params.id)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }

    const body = await req.json();
    const member = {
        surname: String(body.surname || "").trim(),
        name: String(body.name || "").trim(),
        fatherName: String(body.fatherName || "").trim(),
        birthday: body.birthday,
        dateOfRegistration: body.dateOfRegistration || undefined,
        dateOfDischarge: body.dateOfDischarge || undefined,
        isOwner: Boolean(body.isOwner),
    };
    if (!member.surname || !member.name || !member.fatherName || !member.birthday ||
        (member.dateOfDischarge && !member.dateOfRegistration)) {
        return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    await connectMongoDB();
    const household = await Object.findOne({ _id: params.id, owner: session.user.id });
    if (!household) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    // Лише один власник домогосподарства
    if (member.isOwner) {
        household.householdMembers.forEach((m: { isOwner: boolean }) => {
            m.isOwner = false;
        });
    }
    household.householdMembers.push(member);
    try {
        await household.save();
    } catch (error) {
        if (error instanceof mongoose.Error.ValidationError) {
            return NextResponse.json({ error: "Invalid data" }, { status: 400 });
        }
        throw error;
    }
    return NextResponse.json({ data: household }, { status: 201 });
}
