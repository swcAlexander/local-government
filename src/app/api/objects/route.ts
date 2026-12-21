import Household from "@/libs/models/object";
import connectMongoDB from "@/libs/mongodb";
import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/authOptions";
import { inTransaction, isHouseholdLinked } from "@/libs/families";

export async function GET() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ data: [], error: "Unauthorized" }, { status: 401 });
    }
    await connectMongoDB();
    const data = await Household.find({ owner: session.user.id }).sort({ createdAt: -1 });
    return NextResponse.json({data}, {status: 201});  
}

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const data = await req.json();
    await connectMongoDB();
    const created = await Household.create({ ...data, owner: session.user.id });
    return NextResponse.json({message: "Object created!", data: created}, {status: 201});
}

export async function DELETE(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const id = req.nextUrl.searchParams.get('id');
    if (!id || !mongoose.isValidObjectId(id)) {
        return NextResponse.json({ error: "Invalid id" }, { status: 400 });
    }
    await connectMongoDB();
    const owner = session.user.id;
    return inTransaction(async (dbSession) => {
        const household = await Household.findOne({ _id: id, owner }).session(dbSession);
        if (!household) return NextResponse.json({ error: "Not found" }, { status: 404 });
        if (await isHouseholdLinked(owner, id, dbSession)) {
            return NextResponse.json({ error: "Спочатку видаліть родинні зв’язки людей цього господарства." }, { status: 409 });
        }
        await Household.findOneAndDelete({ _id: id, owner }, { session: dbSession });
        return NextResponse.json({ message: "Object deleted!" }, { status: 200 });
    });
}